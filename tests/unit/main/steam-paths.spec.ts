// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import path from "path";
import { describe, expect, it } from "vitest";
import { resolveSteamAppId, steamApiLibraryPath, steamworksDir } from "@main/steam/steam-paths";

describe("steamworksDir", () => {
    it("is beside the app's resources when packaged", () => {
        expect(steamworksDir({ isPackaged: true, resourcesPath: "/install/resources", appPath: "/install/resources/app.asar" })).toBe(path.join("/install/resources", "steamworks"));
    });

    it("is at the checkout root in development", () => {
        expect(steamworksDir({ isPackaged: false, resourcesPath: "/electron/resources", appPath: "/src/bar-lobby" })).toBe(path.join("/src/bar-lobby", "steamworks"));
    });
});

describe("steamApiLibraryPath", () => {
    it("names the SDK's 64-bit library for each supported platform", () => {
        expect(steamApiLibraryPath("/sdk", "win32")).toBe(path.join("/sdk", "redistributable_bin", "win64", "steam_api64.dll"));
        expect(steamApiLibraryPath("/sdk", "linux")).toBe(path.join("/sdk", "redistributable_bin", "linux64", "libsteam_api.so"));
    });

    it("has none for an unsupported platform", () => {
        expect(steamApiLibraryPath("/sdk", "darwin")).toBeUndefined();
    });
});

describe("resolveSteamAppId", () => {
    it("prefers the ID Steam launched with, so a playtest app initialises as itself", () => {
        expect(resolveSteamAppId({ env: "2000", metadata: 1000 })).toBe(2000);
    });

    it("falls back to the packaged ID", () => {
        expect(resolveSteamAppId({ env: undefined, metadata: 1000 })).toBe(1000);
        expect(resolveSteamAppId({ env: "", metadata: 1000 })).toBe(1000);
    });

    it("ignores a variable that is not an App ID", () => {
        expect(resolveSteamAppId({ env: "spacewar", metadata: 1000 })).toBe(1000);
        expect(resolveSteamAppId({ env: "0", metadata: undefined })).toBeUndefined();
    });

    it("has none when neither names one", () => {
        expect(resolveSteamAppId({ env: undefined, metadata: undefined })).toBeUndefined();
    });
});
