// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";
import path from "path";
import { homedir } from "os";
import { app, type NativeImage } from "electron";
import { logger } from "@main/utils/logger";

const log = logger("desktop-integration");

// Electron uses `desktopName` from package.json as the Wayland app_id and the X11 WM_CLASS, and a desktop
// matches the lobby's windows to the entry of the same name. Keep the two equal.
export const DESKTOP_ID = "bar-lobby";

// Marks an entry this module wrote, so one the user or an AppImage integration tool wrote is never replaced.
const GENERATED_KEY = "X-BAR-Lobby-Generated";

// Desktop Entry spec: every string value escapes backslash, newline, tab and carriage return.
function escapeValue(value: string): string {
    return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\t/g, "\\t").replace(/\r/g, "\\r");
}

// An Exec argument is quoted, with the characters reserved inside quotes escaped, and % doubled so it is
// not read as a field code. The result is then escaped like any other string value.
function execArgument(file: string): string {
    const quoted = `"${file.replace(/["`$\\]/g, "\\$&")}"`;
    return escapeValue(quoted.replace(/%/g, "%%"));
}

export function desktopEntry(options: { appImage: string; icon: string }): string {
    return [
        "[Desktop Entry]",
        "Type=Application",
        "Name=Beyond All Reason",
        `Exec=${execArgument(options.appImage)} %U`,
        `Icon=${escapeValue(options.icon)}`,
        "Terminal=false",
        // Not a menu entry: it only gives the desktop an icon for the lobby's windows.
        "NoDisplay=true",
        `StartupWMClass=${DESKTOP_ID}`,
        `${GENERATED_KEY}=true`,
        "",
    ].join("\n");
}

function writeIfChanged(file: string, data: Buffer | string): boolean {
    const bytes = Buffer.from(data);
    try {
        if (fs.readFileSync(file).equals(bytes)) return false;
    } catch {
        // Missing or unreadable: write it.
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, bytes);
    fs.renameSync(temp, file);
    return true;
}

export type DesktopEntryResult = "written" | "unchanged" | "not-ours";

export function writeDesktopEntry(options: { appImage: string; dataHome: string; iconPng: Buffer }): DesktopEntryResult {
    const entryFile = path.join(options.dataHome, "applications", `${DESKTOP_ID}.desktop`);
    const iconFile = path.join(options.dataHome, "icons", `${DESKTOP_ID}.png`);

    let existing: string | undefined;
    try {
        existing = fs.readFileSync(entryFile, "utf8");
    } catch {
        existing = undefined;
    }
    if (existing !== undefined && !existing.split("\n").includes(`${GENERATED_KEY}=true`)) return "not-ours";

    const iconChanged = writeIfChanged(iconFile, options.iconPng);
    const entryChanged = writeIfChanged(entryFile, desktopEntry({ appImage: options.appImage, icon: iconFile }));

    return iconChanged || entryChanged ? "written" : "unchanged";
}

/**
 * On native Wayland the desktop takes a window's icon from the desktop entry whose name matches the app_id,
 * not from the window. An AppImage run directly installs no entry, so without this the lobby shows a
 * generic icon there. The AppImage's path changes when it updates itself, so the entry is refreshed on
 * every launch.
 */
export function installAppImageDesktopEntry(icon: NativeImage): void {
    const appImage = process.env.APPIMAGE;
    if (process.platform !== "linux" || !app.isPackaged || !appImage) return;

    const xdgDataHome = process.env.XDG_DATA_HOME;
    const dataHome = xdgDataHome && path.isAbsolute(xdgDataHome) ? xdgDataHome : path.join(homedir(), ".local", "share");

    try {
        const result = writeDesktopEntry({ appImage, dataHome, iconPng: icon.toPNG() });
        if (result === "written") log.info(`Updated the desktop entry for ${appImage}`);
        if (result === "not-ours") log.info(`Leaving the existing ${DESKTOP_ID}.desktop alone: this lobby did not write it`);
    } catch (err) {
        log.warn("Could not write the desktop entry, the window may show a generic icon", err);
    }
}
