// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import path from "path";
import fs from "fs";
import { app } from "electron";
import { Edition, EditionFeatures, editionFeatures, parseSteamAppId, parseSteamworksSdkVersion, resolveEdition } from "@shared/edition";

// Resolved before the single-instance lock and the paths, so nothing here may open the log file.

function readPackageJson() {
    try {
        return fs.readFileSync(path.join(app.getAppPath(), "package.json"), "utf8");
    } catch {
        return undefined;
    }
}

const packageJson = readPackageJson();

export const EDITION: Edition = resolveEdition({ isPackaged: app.isPackaged, packageJson, envEdition: process.env.BAR_EDITION });
export const EDITION_FEATURES: EditionFeatures = editionFeatures(EDITION);
export const STEAM_APP_ID_FROM_METADATA = parseSteamAppId(packageJson);
export const STEAMWORKS_SDK_VERSION = parseSteamworksSdkVersion(packageJson);
