// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    app: { isPackaged: true },
    loadSteamworks: vi.fn(),
    restartAppIfNecessary: vi.fn(),
}));

vi.mock("electron", () => ({ app: mocks.app }));
vi.mock("@main/steam/steam-loader", () => ({ loadSteamworks: mocks.loadSteamworks }));

async function importWith(edition: "steam" | "standalone", metadataAppId: number | undefined) {
    const { editionFeatures } = await vi.importActual<typeof import("@shared/edition")>("@shared/edition");
    vi.doMock("@main/config/edition", () => ({ EDITION_FEATURES: editionFeatures(edition), STEAM_APP_ID_FROM_METADATA: metadataAppId }));

    return import("@main/steam/steam-restart");
}

describe("relaunchedThroughSteam", () => {
    beforeEach(() => {
        vi.resetModules();
        vi.spyOn(console, "log").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        mocks.app.isPackaged = true;
        vi.stubEnv("SteamAppId", "");
        mocks.loadSteamworks.mockReturnValue({ status: "loaded", steam: { restartAppIfNecessary: mocks.restartAppIfNecessary } });
        mocks.restartAppIfNecessary.mockReturnValue(false);
    });

    afterEach(() => {
        vi.clearAllMocks();
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it("asks Steam to start a packaged build started outside it", async () => {
        mocks.restartAppIfNecessary.mockReturnValue(true);
        const { relaunchedThroughSteam } = await importWith("steam", 1000);

        expect(relaunchedThroughSteam()).toBe(true);
        expect(mocks.restartAppIfNecessary).toHaveBeenCalledWith(1000);
    });

    it("carries on when Steam says the client may run as it is", async () => {
        const { relaunchedThroughSteam } = await importWith("steam", 1000);

        expect(relaunchedThroughSteam()).toBe(false);
    });

    it("leaves a client Steam launched alone", async () => {
        vi.stubEnv("SteamAppId", "1000");
        const { relaunchedThroughSteam } = await importWith("steam", 1000);

        expect(relaunchedThroughSteam()).toBe(false);
        expect(mocks.loadSteamworks).not.toHaveBeenCalled();
    });

    it("never loads the library for the standalone edition, development or a build without an App ID", async () => {
        expect((await importWith("standalone", 1000)).relaunchedThroughSteam()).toBe(false);
        vi.resetModules();
        expect((await importWith("steam", undefined)).relaunchedThroughSteam()).toBe(false);
        vi.resetModules();
        mocks.app.isPackaged = false;
        expect((await importWith("steam", 1000)).relaunchedThroughSteam()).toBe(false);

        expect(mocks.loadSteamworks).not.toHaveBeenCalled();
    });

    it("carries on when the library is missing", async () => {
        mocks.loadSteamworks.mockReturnValue({ status: "library_missing", libraryPath: "/x/steam_api64.dll" });
        const { relaunchedThroughSteam } = await importWith("steam", 1000);

        expect(relaunchedThroughSteam()).toBe(false);
        expect(console.warn).toHaveBeenCalled();
    });

    it("carries on when the library throws", async () => {
        mocks.loadSteamworks.mockImplementation(() => {
            throw new Error("bad library");
        });
        const { relaunchedThroughSteam } = await importWith("steam", 1000);

        expect(relaunchedThroughSteam()).toBe(false);
    });
});
