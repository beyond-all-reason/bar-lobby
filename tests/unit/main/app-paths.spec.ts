// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { homedir } from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Edition, editionFeatures } from "@shared/edition";

// Absolute on every host, so path.resolve leaves it where it is.
const root = path.resolve("/bar-test");
const installDir = path.join(root, "Windows_Build");
const exePath = path.join(installDir, "BeyondAllReason.exe");
const appData = path.join(root, "AppData", "Roaming");
const xdgState = path.join(root, "xdg-state");
const xdgData = path.join(root, "xdg-data");

const touchedEnv = ["BAR_ASSETS_PATH", "BAR_STATE_PATH", "BAR_CONTENT_PATH", "BAR_CUSTOM_CONTENT_PATH", "APPDATA", "XDG_STATE_HOME", "XDG_DATA_HOME"] as const;
const savedEnv: Partial<Record<(typeof touchedEnv)[number], string | undefined>> = {};
const savedPlatform = process.platform;

// app.ts settles its paths while loading, so each case loads its own copy against the edition, platform
// and packaging it is about.
async function loadPaths(options: { edition: Edition; platform: NodeJS.Platform; isPackaged?: boolean }) {
    Object.defineProperty(process, "platform", { value: options.platform });
    vi.resetModules();
    vi.doMock("electron", () => ({
        app: {
            isPackaged: options.isPackaged ?? true,
            getPath: (name: string) => ({ exe: exePath, appData })[name] ?? "",
            setPath: vi.fn(),
        },
    }));
    vi.doMock("@main/config/edition", () => ({ EDITION: options.edition, EDITION_FEATURES: editionFeatures(options.edition) }));

    return import("@main/config/app");
}

describe("app paths", () => {
    beforeEach(() => {
        for (const key of touchedEnv) {
            savedEnv[key] = process.env[key];
            delete process.env[key];
        }
        process.env.APPDATA = appData;
        process.env.XDG_STATE_HOME = xdgState;
        process.env.XDG_DATA_HOME = xdgData;
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    afterEach(() => {
        for (const key of touchedEnv) {
            if (savedEnv[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = savedEnv[key];
            }
        }
        Object.defineProperty(process, "platform", { value: savedPlatform });
        vi.doUnmock("electron");
        vi.doUnmock("@main/config/edition");
        vi.restoreAllMocks();
    });

    describe("steam", () => {
        it("reads assets from beside the executable and keeps the standalone state dir on Windows", async () => {
            const paths = await loadPaths({ edition: "steam", platform: "win32" });

            expect(paths.getAssetsPath()).toBe(path.join(installDir, "assets"));
            expect(paths.STATE_PATH).toBe(path.join(appData, "BeyondAllReason"));
        });

        it("reads assets from beside the executable and keeps the standalone state dir on Linux", async () => {
            const paths = await loadPaths({ edition: "steam", platform: "linux" });

            expect(paths.getAssetsPath()).toBe(path.join(installDir, "assets"));
            expect(paths.STATE_PATH).toBe(path.join(xdgState, "BeyondAllReason"));
        });

        it("downloads into the state data dir and removes maps only from there", async () => {
            const paths = await loadPaths({ edition: "steam", platform: "linux" });

            expect(paths.getContentWriteRoot()).toBe(paths.WRITE_DATA_PATH);
            expect(paths.getRemovableMapsPaths()).toEqual([path.join(paths.WRITE_DATA_PATH, "maps")]);
            // Still read from both, or the bundled maps would never be found.
            expect(paths.getMapsPaths()).toEqual([path.join(paths.WRITE_DATA_PATH, "maps"), path.join(installDir, "assets", "maps")]);
        });

        it("still lets BAR_ASSETS_PATH and BAR_STATE_PATH override the defaults", async () => {
            process.env.BAR_ASSETS_PATH = path.join(root, "override-assets");
            process.env.BAR_STATE_PATH = path.join(root, "override-state");

            const paths = await loadPaths({ edition: "steam", platform: "win32" });

            expect(paths.getAssetsPath()).toBe(path.join(root, "override-assets"));
            expect(paths.STATE_PATH).toBe(path.join(root, "override-state"));
            expect(paths.getContentWriteRoot()).toBe(path.join(root, "override-state", "data"));
        });

        it("uses the development directories when unpackaged", async () => {
            const paths = await loadPaths({ edition: "steam", platform: "linux", isPackaged: false });

            expect(paths.getAssetsPath()).toBe(path.join(process.cwd(), "assets"));
            expect(paths.STATE_PATH).toBe(path.join(process.cwd(), "state"));
        });
    });

    describe("standalone", () => {
        it("keeps assets beside the executable on Windows", async () => {
            const paths = await loadPaths({ edition: "standalone", platform: "win32" });

            expect(paths.getAssetsPath()).toBe(path.join(installDir, "assets"));
            expect(paths.STATE_PATH).toBe(path.join(appData, "BeyondAllReason"));
        });

        it("keeps assets under XDG_DATA_HOME on Linux", async () => {
            const paths = await loadPaths({ edition: "standalone", platform: "linux" });

            expect(paths.getAssetsPath()).toBe(path.join(xdgData, "BeyondAllReason", "assets"));
            expect(paths.STATE_PATH).toBe(path.join(xdgState, "BeyondAllReason"));
        });

        it("falls back to the Linux XDG paths on an unsupported platform", async () => {
            const paths = await loadPaths({ edition: "standalone", platform: "darwin" });

            expect(paths.getAssetsPath()).toBe(path.join(xdgData, "BeyondAllReason", "assets"));
            expect(paths.STATE_PATH).toBe(path.join(xdgState, "BeyondAllReason"));
        });

        it("downloads into the assets dir and may remove maps from every maps dir", async () => {
            const paths = await loadPaths({ edition: "standalone", platform: "win32" });

            expect(paths.getContentWriteRoot()).toBe(paths.getAssetsPath());
            expect(paths.getRemovableMapsPaths()).toEqual(paths.getMapsPaths());
        });
    });

    describe("synced and engine config paths", () => {
        it("keeps synced files under the local profile, apart from the client's own engine config", async () => {
            const paths = await loadPaths({ edition: "steam", platform: "win32" });
            const state = path.join(appData, "BeyondAllReason");

            expect(paths.getSyncedPath()).toBe(path.join(state, "saves", "local"));
            expect(paths.getSavesPath()).toBe(path.join(state, "saves", "local", "singleplayer"));
            expect(paths.getSyncedSettingsPath()).toBe(path.join(state, "saves", "local", "settings"));
            expect(paths.getProfileConfigPath()).toBe(paths.CONFIG_PATH);
            expect(paths.LEGACY_SAVES_PATH).toBe(path.join(state, "saves", "singleplayer"));
            expect(paths.ENGINE_DEFAULTS_PATH).toBe(path.join(state, "engine-config", "defaults"));
            expect(paths.ENGINE_CONFIG_VARS_PATH).toBe(path.join(state, "engine-config", "config-vars"));
            expect(paths.ENGINE_SCRATCH_PATH).toBe(path.join(state, "engine-config", "scratch"));
        });
    });

    describe("the place Steam Cloud syncs", () => {
        it("is the state dir on Windows, whatever moves it", async () => {
            const paths = await loadPaths({ edition: "steam", platform: "win32" });
            expect(paths.getSteamCloudStatePath()).toBe(paths.STATE_PATH);

            process.env.BAR_STATE_PATH = path.join(root, "override-state");
            const moved = await loadPaths({ edition: "steam", platform: "win32" });
            expect(moved.getSteamCloudStatePath()).toBe(path.join(appData, "BeyondAllReason"));
        });

        it("is the default state dir on Linux, whatever XDG_STATE_HOME says", async () => {
            const moved = await loadPaths({ edition: "steam", platform: "linux" });
            expect(moved.getSteamCloudStatePath()).toBe(path.join(homedir(), ".local/state", "BeyondAllReason"));
            expect(moved.getSteamCloudStatePath()).not.toBe(moved.STATE_PATH);

            delete process.env.XDG_STATE_HOME;
            const paths = await loadPaths({ edition: "steam", platform: "linux" });
            expect(paths.getSteamCloudStatePath()).toBe(paths.STATE_PATH);
        });
    });

    describe("profile paths", () => {
        it("puts a Steam profile's synced files under its SteamID and its own files beside the shared config", async () => {
            const paths = await loadPaths({ edition: "steam", platform: "win32" });
            const state = path.join(appData, "BeyondAllReason");
            paths.setProfileId("76561198000000001");

            expect(paths.getSavesPath()).toBe(path.join(state, "saves", "76561198000000001", "singleplayer"));
            expect(paths.getSuspendedMissionsPath()).toBe(path.join(state, "saves", "76561198000000001", "missions"));
            expect(paths.getSyncedSettingsPath()).toBe(path.join(state, "saves", "76561198000000001", "settings"));
            expect(paths.getProfileConfigPath()).toBe(path.join(state, "profiles", "76561198000000001"));
            expect(paths.getSavesPath(paths.LOCAL_PROFILE_ID)).toBe(path.join(state, "saves", "local", "singleplayer"));
            expect(paths.getProfileConfigPath(paths.LOCAL_PROFILE_ID)).toBe(paths.CONFIG_PATH);
        });
    });

    describe("singleplayer content roots", () => {
        it("reads official content from the assets dir, then custom content from the state dir, on steam", async () => {
            const paths = await loadPaths({ edition: "steam", platform: "win32" });

            expect(paths.getContentRoots()).toEqual([
                { source: "official", rootId: "official", path: path.join(installDir, "assets", "content") },
                { source: "custom", rootId: "custom", path: path.join(paths.STATE_PATH, "content") },
            ]);
        });

        // Even with depot files copied into its assets dir, a standalone build never reads them as official.
        it("reads only custom content, from the state dir, on standalone", async () => {
            const paths = await loadPaths({ edition: "standalone", platform: "win32" });

            expect(paths.getContentRoots()).toEqual([{ source: "custom", rootId: "custom", path: path.join(paths.STATE_PATH, "content") }]);
        });

        it("lets BAR_CONTENT_PATH and BAR_CUSTOM_CONTENT_PATH move the roots when unpackaged", async () => {
            process.env.BAR_CONTENT_PATH = path.join(root, "official-content");
            process.env.BAR_CUSTOM_CONTENT_PATH = path.join(root, "custom-content");

            const paths = await loadPaths({ edition: "steam", platform: "linux", isPackaged: false });

            expect(paths.getContentRoots().map((contentRoot) => contentRoot.path)).toEqual([path.join(root, "official-content"), path.join(root, "custom-content")]);
        });

        it("ignores the content path overrides when packaged", async () => {
            process.env.BAR_CONTENT_PATH = path.join(root, "official-content");
            process.env.BAR_CUSTOM_CONTENT_PATH = path.join(root, "custom-content");

            const paths = await loadPaths({ edition: "steam", platform: "linux" });

            expect(paths.getContentRoots().map((contentRoot) => contentRoot.path)).toEqual([path.join(paths.getAssetsPath(), "content"), path.join(paths.STATE_PATH, "content")]);
        });
    });
});
