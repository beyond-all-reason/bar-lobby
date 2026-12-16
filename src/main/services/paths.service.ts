// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { BrowserWindow, dialog } from "electron";
import { setAssetsPath, getAssetsPath, STATE_PATH } from "@main/config/app";
import { EDITION, EDITION_FEATURES } from "@main/config/edition";
import { settingsService } from "./settings.service";
import { contentAPI } from "@main/content/content-api";
import { ipcMain, BarIpcWebContents } from "@main/typed-ipc";
import fs from "fs";
import path from "path";
import { logger } from "@main/utils/logger";
import { assertFreeSpace } from "@main/utils/disk-space";

const log = logger("paths.service.ts");

async function copyWithProgress(src: string, dest: string, onProgress: (copied: number, total: number) => void): Promise<void> {
    let copied = 0;
    let total = 0;
    let bytes = 0;

    async function discover(dir: string) {
        try {
            const entries = await fs.promises.readdir(dir, { withFileTypes: true });
            for (const entry of entries) {
                if (entry.isDirectory() && !entry.isSymbolicLink()) {
                    await discover(path.join(dir, entry.name));
                } else {
                    total++;
                    if (entry.isFile()) {
                        bytes += await fs.promises.stat(path.join(dir, entry.name)).then(
                            (stats) => stats.size,
                            () => 0
                        );
                    }
                }
            }
        } catch {
            // skip unreadable entries
        }
    }

    async function copyDir(srcDir: string, destDir: string) {
        await fs.promises.mkdir(destDir, { recursive: true });
        const entries = await fs.promises.readdir(srcDir, { withFileTypes: true });
        for (const entry of entries) {
            const srcPath = path.join(srcDir, entry.name);
            const destPath = path.join(destDir, entry.name);
            if (entry.isSymbolicLink()) {
                const linkTarget = await fs.promises.readlink(srcPath);
                await fs.promises.symlink(linkTarget, destPath);
                copied++;
                onProgress(copied, total);
            } else if (entry.isDirectory()) {
                await copyDir(srcPath, destPath);
            } else {
                await fs.promises.copyFile(srcPath, destPath);
                copied++;
                onProgress(copied, total);
            }
        }
    }

    await discover(src);
    // Checked before the first file lands: running out partway leaves a partial copy filling the destination.
    await assertFreeSpace(dest, bytes);
    await copyDir(src, dest);
}

function validateAssetsPath(newPath: string): string | null {
    if (!newPath || newPath.trim() === "") {
        return "Path must not be empty.";
    }
    const resolved = path.resolve(newPath);
    const resolvedState = path.resolve(STATE_PATH);
    if (resolved === resolvedState || resolved.startsWith(resolvedState + path.sep)) {
        return "Assets path cannot be inside the state directory.";
    }
    const resolvedCurrent = path.resolve(getAssetsPath());
    if (resolved.startsWith(resolvedCurrent + path.sep)) {
        return "New path cannot be inside the current assets directory.";
    }
    if (resolvedCurrent.startsWith(resolved + path.sep)) {
        return "Current assets path cannot be inside the new path.";
    }
    return null;
}

// Checked before anything is copied or moved, not only before the path is saved.
function assertAssetsPathChangeable() {
    if (!EDITION_FEATURES.changeAssetsPath) {
        throw new Error(`The assets path cannot be changed in the ${EDITION} edition.`);
    }
}

async function applyNewPath(newAssetsPath: string) {
    assertAssetsPathChangeable();

    const error = validateAssetsPath(newAssetsPath);
    if (error) {
        throw new Error(error);
    }
    await settingsService.updateSettings({ assetsPath: newAssetsPath });
    setAssetsPath(newAssetsPath);
    await contentAPI.reinit();
}

function registerIpcHandlers(webContents: BarIpcWebContents) {
    ipcMain.handle("paths:selectFolder", async () => {
        const { canceled, filePaths } = await dialog.showOpenDialog({
            defaultPath: getAssetsPath(),
            properties: ["openDirectory"],
        });
        return canceled ? null : filePaths[0];
    });

    // The taskbar still appears over a borderless window while a native dialog is open. Only an
    // in-app picker would avoid that.
    ipcMain.handle("paths:selectImages", async (event) => {
        const parent = BrowserWindow.fromWebContents(event.sender);
        const options = {
            properties: ["openFile", "multiSelections"] as const,
            filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg"] }],
        };
        const { canceled, filePaths } = parent
            ? await dialog.showOpenDialog(parent, { ...options, properties: [...options.properties] })
            : await dialog.showOpenDialog({ ...options, properties: [...options.properties] });

        return canceled ? [] : filePaths;
    });

    ipcMain.handle("paths:moveAndChangePath", async (_, newAssetsPath: string) => {
        assertAssetsPathChangeable();
        const oldAssetsPath = getAssetsPath();
        await copyWithProgress(oldAssetsPath, newAssetsPath, (copied, total) => {
            webContents.send("paths:copyProgress", { copied, total });
        });
        await applyNewPath(newAssetsPath);
        const rootDir = path.parse(oldAssetsPath).root;
        if (oldAssetsPath === rootDir || oldAssetsPath === path.dirname(rootDir)) {
            log.warn(`Refusing to delete suspicious path: ${oldAssetsPath}`);
            return;
        }
        await fs.promises.rm(oldAssetsPath, { recursive: true, force: true });
    });

    ipcMain.handle("paths:copyAndChangePath", async (_, newAssetsPath: string) => {
        assertAssetsPathChangeable();
        await copyWithProgress(getAssetsPath(), newAssetsPath, (copied, total) => {
            webContents.send("paths:copyProgress", { copied, total });
        });
        await applyNewPath(newAssetsPath);
    });

    ipcMain.handle("paths:changePath", async (_, newAssetsPath: string) => {
        await applyNewPath(newAssetsPath);
    });

    ipcMain.handle("paths:getCurrentAssetsPath", () => getAssetsPath());
}

export const pathsService = { registerIpcHandlers };
