// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { findSteamworksFiles } from "../../../tools/check-no-steamworks-files";

describe("findSteamworksFiles", () => {
    it("finds Valve's libraries wherever they are", () => {
        const files = ["steamworks/redistributable_bin/win64/steam_api64.dll", "vendor/libsteam_api.so", "x/Steam_API.dll", "lib/osx/libsteam_api.dylib", "sdk/steam_api64.lib"];

        expect(findSteamworksFiles(files)).toEqual(files);
    });

    it("finds anything under the development folder or an SDK folder", () => {
        expect(findSteamworksFiles(["steamworks/SDK_VERSION", "deep/steamworks_sdk/public/steam/steam_api.h", "steam_appid.txt"])).toHaveLength(3);
    });

    it("leaves our own Steam code alone", () => {
        const files = ["src/main/steam/steam-paths.ts", "src/main/services/steam.service.ts", "src/shared/steam.ts", "docs/steamworks.md", "src/steamworks/x.ts"];

        expect(findSteamworksFiles(files)).toEqual([]);
    });
});
