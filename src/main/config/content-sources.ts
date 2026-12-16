// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { net } from "electron";
import { configService } from "@main/services/config.service";

export interface EngineReleaseInfo {
    filename: string;
    springname: string;
    md5: string;
    category: string;
    version: string;
    path: string;
    tags: string[];
    size: number;
    timestamp: string;
    mirrors: string[];
}

const findEngineReleaseUrl = (engineVersion: string) => {
    const archStr = process.platform === "win32" ? "engine_windows64" : "engine_linux64";
    const url = new URL(configService.getConfig().engineReleaseUrl);
    url.searchParams.set("category", archStr);
    url.searchParams.set("springname", engineVersion);
    return url;
};

export const getEngineReleaseInfo = async (engineVersion: string) => {
    const engineReleaseUrl = findEngineReleaseUrl(engineVersion);
    const engineResponse = await net.fetch(engineReleaseUrl.toString());
    if (!engineResponse.ok) {
        throw new Error(`Failed to fetch engine release info for ${engineVersion}: HTTP ${engineResponse.status} ${engineResponse.statusText}`);
    }
    const releases: unknown = await engineResponse.json();
    if (!Array.isArray(releases)) {
        throw new Error(`Malformed engine release info for ${engineVersion}: expected an array`);
    }
    if (!releases.length) {
        throw new Error(`No engine release found for ${engineVersion}`);
    }
    return releases[0] as EngineReleaseInfo;
};
