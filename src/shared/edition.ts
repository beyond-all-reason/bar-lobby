// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

/**
 * Which distribution of the client this is. The same code ships as every edition: a packager names its
 * edition with `barEdition` in the packaged package.json (electron-builder `extraMetadata`), and
 * anything else, including no key at all, is the standalone client.
 */
export type Edition = "standalone" | "steam";

// Only a name we know switches anything off. A typo in a packaging config must not quietly turn a
// standalone build into one that can never update or download a game.
function asEdition(value: unknown): Edition | undefined {
    return value === "standalone" || value === "steam" ? value : undefined;
}

export function parseEditionMetadata(packageJson: string | undefined): Edition {
    if (packageJson === undefined) {
        return "standalone";
    }

    try {
        return asEdition((JSON.parse(packageJson) as { barEdition?: unknown })?.barEdition) ?? "standalone";
    } catch {
        return "standalone";
    }
}

/**
 * The Steam App ID a packager wrote as `steamAppId`, used to relaunch through Steam when the client was
 * started some other way. Anything but a positive integer counts as absent.
 */
export function parseSteamAppId(packageJson: string | undefined): number | undefined {
    if (packageJson === undefined) {
        return undefined;
    }

    try {
        const value = (JSON.parse(packageJson) as { steamAppId?: unknown })?.steamAppId;
        return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
    } catch {
        return undefined;
    }
}

// The Steamworks SDK the pinned steamworks-ffi-node is built against, and so the version of Valve's library
// a packager must ship.
export function parseSteamworksSdkVersion(packageJson: string | undefined): string | undefined {
    if (packageJson === undefined) {
        return undefined;
    }

    try {
        const value = (JSON.parse(packageJson) as { steamworksSdkVersion?: unknown })?.steamworksSdkVersion;
        return typeof value === "string" && value !== "" ? value : undefined;
    } catch {
        return undefined;
    }
}

/**
 * The environment override exists to try an edition from `npm start`. A packaged build answers only to
 * what it was packaged as, so a stray variable on a player's machine cannot change what it is.
 */
export function resolveEdition(options: { isPackaged: boolean; packageJson: string | undefined; envEdition: string | undefined }): Edition {
    const fromEnv = options.isPackaged ? undefined : asEdition(options.envEdition);

    return fromEnv ?? parseEditionMetadata(options.packageJson);
}

export function editionFeatures(edition: Edition) {
    return {
        // electron-updater; Steam updates the client itself.
        selfUpdate: edition === "standalone",
        // Engines, games and the pool seed.
        downloadEngineAndGame: edition === "standalone",
        // The one switch for map downloads. Everything that lists, offers or fetches a map asks whether maps
        // can be acquired rather than which edition this is, so turning this on restores all of it.
        downloadMaps: edition === "standalone",
        changeAssetsPath: edition === "standalone",
        // Steam owns the assets root and verifies it, so nothing may be written or removed under it.
        assetsReadOnly: edition === "steam",
        // The assets root sits beside the executable on every platform, not only on Windows.
        assetsBesideExecutable: edition === "steam",
        // Singleplayer content from the official content depot, which only a Steam install ships.
        officialContent: edition === "steam",
        // Singleplayer content a player puts in their own folder, on every edition.
        customContent: true,
        // The Steamworks API: Steam identity and auth tickets. Nothing else loads the Steam library.
        steamApi: edition === "steam",
        // The client asks for the EULA itself. Once Steam is confirmed to show it before launching, this becomes
        // `edition === "standalone"`.
        showEula: true as boolean,
    } as const;
}

export type EditionFeatures = ReturnType<typeof editionFeatures>;

export function canAcquireInEdition(features: EditionFeatures, contentType: "engine" | "game" | "map") {
    if (contentType === "engine" || contentType === "game") {
        return features.downloadEngineAndGame;
    }
    if (contentType === "map") {
        return features.downloadMaps;
    }

    // Reached over IPC, so an unknown type is left for the provider lookup to reject as the caller bug it is.
    return true;
}

// What main refuses to do because of the edition. Sent as codes so the renderer words them itself.
export type EditionRefusal = "content_bundled_with_install" | "content_unavailable_in_edition";

// Engines and games arrive with the install on an edition that does not download them, so a missing one
// means the install is damaged and only the store that installed it can put it back. A map may never have
// been part of the install at all, so a missing one is only unavailable.
export function refusalFor(contentType: "engine" | "game" | "map"): EditionRefusal {
    return contentType === "map" ? "content_unavailable_in_edition" : "content_bundled_with_install";
}

export class EditionRefusalError extends Error {
    readonly refusal: EditionRefusal;

    constructor(refusal: EditionRefusal, subject: string) {
        super(`${refusal}: ${subject}`);
        this.name = "EditionRefusalError";
        this.refusal = refusal;
    }
}

// An error thrown in main reaches the renderer as its message alone, prefixed by whatever carried it,
// so past the IPC boundary a refusal is recognised by the name and code it was written with.
const refusalInMessage = /EditionRefusalError: \w+:/;

export function isEditionRefusal(error: unknown) {
    return error instanceof EditionRefusalError || (error instanceof Error && refusalInMessage.test(error.message));
}
