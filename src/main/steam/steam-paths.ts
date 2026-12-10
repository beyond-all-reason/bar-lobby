// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import path from "path";

/**
 * Where Valve's redistributable Steam library is looked for. A packaged build gets it from the packager
 * beside the app's other resources; a development checkout has a gitignored copy at its root.
 */
export function steamworksDir(options: { isPackaged: boolean; resourcesPath: string; appPath: string }) {
    return path.join(options.isPackaged ? options.resourcesPath : options.appPath, "steamworks");
}

// The layout the SDK's redistributable_bin folder ships with, which steamworks-ffi-node expects under its SDK path.
export function steamApiLibraryPath(dir: string, platform: NodeJS.Platform): string | undefined {
    if (platform === "win32") {
        return path.join(dir, "redistributable_bin", "win64", "steam_api64.dll");
    }
    if (platform === "linux") {
        return path.join(dir, "redistributable_bin", "linux64", "libsteam_api.so");
    }

    return undefined;
}

function asAppId(value: unknown): number | undefined {
    const id = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;

    return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

/**
 * Steam sets SteamAppId when it launches the client, and that wins so a playtest or demo app sharing these
 * depots initialises as itself. The packaged ID covers a start outside Steam; in development the variable
 * is set by hand, usually to 480.
 */
export function resolveSteamAppId(options: { env: string | undefined; metadata: number | undefined }): number | undefined {
    return asAppId(options.env) ?? asAppId(options.metadata);
}
