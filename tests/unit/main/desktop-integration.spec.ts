// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DESKTOP_ID, desktopEntry, writeDesktopEntry } from "@main/desktop-integration";

const ICON = Buffer.from("png-bytes");

describe("desktop integration", () => {
    let dataHome: string;
    const entryFile = () => path.join(dataHome, "applications", `${DESKTOP_ID}.desktop`);
    const iconFile = () => path.join(dataHome, "icons", `${DESKTOP_ID}.png`);

    beforeEach(() => {
        dataHome = fs.mkdtempSync(path.join(os.tmpdir(), "bar-desktop-"));
    });

    afterEach(() => {
        fs.rmSync(dataHome, { recursive: true, force: true });
    });

    it("matches desktopName in package.json, which Electron uses as the app_id", () => {
        const packageJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"));

        expect(packageJson.desktopName).toBe(`${DESKTOP_ID}.desktop`);
    });

    it("writes a hidden entry that launches the AppImage and points at the icon", () => {
        expect(writeDesktopEntry({ appImage: "/home/u/Apps/BeyondAllReason-1.0.AppImage", dataHome, iconPng: ICON })).toBe("written");

        const entry = fs.readFileSync(entryFile(), "utf8");
        expect(entry).toContain('Exec="/home/u/Apps/BeyondAllReason-1.0.AppImage" %U\n');
        // A Windows temp path has backslashes, which the entry escapes.
        expect(entry).toContain(`Icon=${iconFile().replaceAll("\\", "\\\\")}\n`);
        expect(entry).toContain("NoDisplay=true\n");
        expect(entry).toContain(`StartupWMClass=${DESKTOP_ID}\n`);
        expect(fs.readFileSync(iconFile())).toEqual(ICON);
    });

    it("leaves unchanged files alone and follows the AppImage when it moves", () => {
        writeDesktopEntry({ appImage: "/apps/BeyondAllReason-1.0.AppImage", dataHome, iconPng: ICON });

        expect(writeDesktopEntry({ appImage: "/apps/BeyondAllReason-1.0.AppImage", dataHome, iconPng: ICON })).toBe("unchanged");
        expect(writeDesktopEntry({ appImage: "/apps/BeyondAllReason-1.1.AppImage", dataHome, iconPng: ICON })).toBe("written");
        expect(fs.readFileSync(entryFile(), "utf8")).toContain('Exec="/apps/BeyondAllReason-1.1.AppImage" %U\n');
    });

    it("never replaces an entry it did not write", () => {
        fs.mkdirSync(path.dirname(entryFile()), { recursive: true });
        fs.writeFileSync(entryFile(), "[Desktop Entry]\nName=Mine\n");

        expect(writeDesktopEntry({ appImage: "/apps/a.AppImage", dataHome, iconPng: ICON })).toBe("not-ours");
        expect(fs.readFileSync(entryFile(), "utf8")).toBe("[Desktop Entry]\nName=Mine\n");
        expect(fs.existsSync(iconFile())).toBe(false);
    });

    it("escapes paths so they stay one quoted Exec argument", () => {
        const entry = desktopEntry({ appImage: '/a b/100% "x" $y`z`\\w.AppImage', icon: "/i\\n.png" });

        expect(entry).toContain('Exec="/a b/100%% \\\\"x\\\\" \\\\$y\\\\`z\\\\`\\\\\\\\w.AppImage" %U\n');
        expect(entry).toContain("Icon=/i\\\\n.png\n");
    });
});
