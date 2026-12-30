// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ dir: "", profileId: "local", info: [] as string[] }));

vi.mock("@main/utils/logger", () => ({ logger: () => ({ debug: vi.fn(), info: (text: string) => state.info.push(text), warn: vi.fn(), error: vi.fn() }) }));
vi.mock("@main/config/app", async () => {
    const p = await import("path");
    const configPath = () => p.join(state.dir, "config");

    return {
        LOCAL_PROFILE_ID: "local",
        get CONFIG_PATH() {
            return configPath();
        },
        getProfileId: () => state.profileId,
        setProfileId: (id: string) => (state.profileId = id),
        getSyncedPath: (id = state.profileId) => p.join(state.dir, "saves", id),
        getSyncedSettingsPath: (id = state.profileId) => p.join(state.dir, "saves", id, "settings"),
        getProfileConfigPath: (id = state.profileId) => (id === "local" ? configPath() : p.join(state.dir, "profiles", id)),
    };
});

const STEAM_A = "76561198000000001";
const STEAM_B = "76561198000000002";

const file = (...parts: string[]) => path.join(state.dir, ...parts);
const write = (relative: string, value: unknown) => {
    fs.mkdirSync(path.dirname(file(relative)), { recursive: true });
    fs.writeFileSync(file(relative), JSON.stringify(value));
};
const read = (relative: string) => JSON.parse(fs.readFileSync(file(relative), "utf-8"));

async function load() {
    vi.resetModules();

    return import("@main/config/profile");
}

beforeEach(() => {
    state.dir = fs.mkdtempSync(path.join(os.tmpdir(), "bar-profile-"));
    state.profileId = "local";
    state.info = [];
});

afterEach(() => {
    fs.rmSync(state.dir, { recursive: true, force: true });
});

describe("choosing the profile", () => {
    it("uses the local profile on the standalone edition, whatever Steam says", async () => {
        const { chooseProfile } = await load();

        expect(chooseProfile({ steamEdition: false, steamId: STEAM_A, lastSteamProfile: STEAM_B })).toBe("local");
    });

    it("uses the Steam account's profile when Steam names one", async () => {
        const { chooseProfile } = await load();

        expect(chooseProfile({ steamEdition: true, steamId: STEAM_A, lastSteamProfile: STEAM_B })).toBe(STEAM_A);
    });

    it("falls back to the last Steam profile, then the local one, without a Steam account", async () => {
        const { chooseProfile } = await load();

        expect(chooseProfile({ steamEdition: true, lastSteamProfile: STEAM_B })).toBe(STEAM_B);
        expect(chooseProfile({ steamEdition: true })).toBe("local");
    });

    it("never uses an id that isn't a SteamID64 as a folder name", async () => {
        const { chooseProfile } = await load();

        expect(chooseProfile({ steamEdition: true, steamId: "../config", lastSteamProfile: "..\\x" })).toBe("local");
    });
});

describe("starting a profile", () => {
    beforeEach(() => {
        write("config/settings.json", { fullscreen: false, useDefaultServer: false, musicVolume: 5, sfxVolume: 40, language: "de", favoriteMaps: ["Map A"] });
        write("config/custom-lobbies.json", { tagsServer: "server", autoRefresh: true });
        write("config/account.json", { token: "secret" });
        write("saves/local/singleplayer/campaign.json", { progress: 1 });
        write("saves/local/settings/engine.json", { values: { X: "1" } });
    });

    it("copies the local profile into the first Steam profile, without the stored login", async () => {
        const { initProfile } = await load();

        expect(await initProfile({ steamEdition: true, steamId: STEAM_A })).toBe(STEAM_A);

        expect(state.profileId).toBe(STEAM_A);
        const settings = read(`profiles/${STEAM_A}/settings.json`);
        expect(settings).toEqual({ loginAutomatically: true, useDefaultServer: false, lobbyServerOverride: "", customServerList: [] });
        expect(read(`saves/${STEAM_A}/settings/lobby.json`)).toEqual({ formatVersion: 1, values: { sfxVolume: 40, language: "de", favoriteMaps: ["Map A"] } });
        expect(read(`profiles/${STEAM_A}/custom-lobbies.json`)).toEqual({ tagsServer: "server", autoRefresh: true });
        expect(fs.existsSync(file(`profiles/${STEAM_A}/account.json`))).toBe(false);
        expect(read(`saves/${STEAM_A}/singleplayer/campaign.json`)).toEqual({ progress: 1 });
        expect(read(`saves/${STEAM_A}/settings/engine.json`)).toEqual({ values: { X: "1" } });
        expect(read("config/profiles.json")).toEqual({ lastSteamProfile: STEAM_A, localAdoptedBy: STEAM_A });
        expect(read("saves/local/singleplayer/campaign.json")).toEqual({ progress: 1 });
        expect(state.info).toContain(`Copied the local profile into the ${STEAM_A} profile`);
    });

    it("starts a later Steam profile fresh", async () => {
        await (await load()).initProfile({ steamEdition: true, steamId: STEAM_A });

        await (await load()).initProfile({ steamEdition: true, steamId: STEAM_B });

        expect(fs.existsSync(file(`profiles/${STEAM_B}`))).toBe(false);
        expect(fs.existsSync(file(`saves/${STEAM_B}`))).toBe(false);
        expect(read("config/profiles.json")).toEqual({ lastSteamProfile: STEAM_B, localAdoptedBy: STEAM_A });
    });

    it("keeps to the last Steam profile and copies nothing when Steam can't say who is playing", async () => {
        write("config/profiles.json", { lastSteamProfile: STEAM_B, localAdoptedBy: STEAM_B });
        const { initProfile } = await load();

        expect(await initProfile({ steamEdition: true })).toBe(STEAM_B);
        expect(fs.existsSync(file(`saves/${STEAM_B}`))).toBe(false);
    });

    it("uses the local profile when the copy fails, and copies what it has by then on the next run", async () => {
        write(`saves/${STEAM_A}`, "a file where the folder should be");
        expect(await (await load()).initProfile({ steamEdition: true, steamId: STEAM_A })).toBe("local");

        expect(state.profileId).toBe("local");
        expect(read("config/profiles.json")).toEqual({});
        expect(fs.existsSync(file(`profiles/${STEAM_A}/settings.json`))).toBe(false);
        expect(fs.existsSync(file(`profiles/${STEAM_A}/custom-lobbies.json`))).toBe(false);
        write("config/settings.json", { sfxVolume: 70, loginAutomatically: false });
        fs.rmSync(file(`saves/${STEAM_A}`));

        expect(await (await load()).initProfile({ steamEdition: true, steamId: STEAM_A })).toBe(STEAM_A);

        expect(read(`profiles/${STEAM_A}/settings.json`)).toMatchObject({ loginAutomatically: false });
        expect(read(`saves/${STEAM_A}/settings/lobby.json`)).toMatchObject({ values: { sfxVolume: 70 } });
        expect(read(`profiles/${STEAM_A}/custom-lobbies.json`)).toEqual({ tagsServer: "server", autoRefresh: true });
        expect(read(`saves/${STEAM_A}/singleplayer/campaign.json`)).toEqual({ progress: 1 });
        expect(read("config/profiles.json")).toEqual({ lastSteamProfile: STEAM_A, localAdoptedBy: STEAM_A });
    });

    it("tries again next run when a file can't be opened, rather than starting from the defaults", async () => {
        fs.rmSync(file("config/settings.json"));
        fs.mkdirSync(file("config/settings.json"));

        expect(await (await load()).initProfile({ steamEdition: true, steamId: STEAM_A })).toBe("local");

        expect(fs.existsSync(file(`profiles/${STEAM_A}/settings.json`))).toBe(false);
        expect(read("config/profiles.json")).toEqual({});
    });

    it("uses the local profile, rather than failing to start, when profiles.json can't be opened", async () => {
        const { initProfile } = await load();
        const { FileStore } = await import("@main/json/file-store");
        vi.spyOn(FileStore.prototype, "init").mockRejectedValue(new Error("ENOSPC"));

        expect(await initProfile({ steamEdition: true, steamId: STEAM_A })).toBe("local");

        expect(state.profileId).toBe("local");
        expect(fs.existsSync(file(`profiles/${STEAM_A}`))).toBe(false);
    });

    it("still uses the Steam profile when it can't be recorded as the last one", async () => {
        write("config/profiles.json", { localAdoptedBy: STEAM_B });
        const { initProfile } = await load();
        const { FileStore } = await import("@main/json/file-store");
        vi.spyOn(FileStore.prototype, "update").mockRejectedValue(new Error("EPERM"));

        expect(await initProfile({ steamEdition: true, steamId: STEAM_A })).toBe(STEAM_A);
        expect(state.profileId).toBe(STEAM_A);
    });

    it("keeps what Steam Cloud already put in the profile, even when the copy fails", async () => {
        write(`saves/${STEAM_A}/singleplayer/campaign.json`, { progress: 5 });
        write(`saves/${STEAM_A}/settings`, "a file where the folder should be");
        await (await load()).initProfile({ steamEdition: true, steamId: STEAM_A });
        expect(read(`saves/${STEAM_A}/singleplayer/campaign.json`)).toEqual({ progress: 5 });

        fs.rmSync(file(`saves/${STEAM_A}/settings`));
        await (await load()).initProfile({ steamEdition: true, steamId: STEAM_A });

        expect(read(`saves/${STEAM_A}/singleplayer/campaign.json`)).toEqual({ progress: 5 });
        expect(read(`saves/${STEAM_A}/settings/engine.json`)).toEqual({ values: { X: "1" } });
    });

    it("keeps the preferences Steam Cloud delivered, and makes no file for ones left at their defaults", async () => {
        const cloud = { formatVersion: 1, values: { language: "fr" } };
        write(`saves/${STEAM_A}/settings/lobby.json`, cloud);
        await (await load()).initProfile({ steamEdition: true, steamId: STEAM_A });
        expect(read(`saves/${STEAM_A}/settings/lobby.json`)).toEqual(cloud);

        fs.rmSync(file("config/profiles.json"));
        write("config/settings.json", { sfxVolume: 5, language: null, favoriteMaps: [] });
        await (await load()).initProfile({ steamEdition: true, steamId: STEAM_B });
        expect(fs.existsSync(file(`saves/${STEAM_B}/settings/lobby.json`))).toBe(false);
    });

    it("takes back the preferences it copied when a later copy fails", async () => {
        const { adoptLocalProfile } = await load();
        write(`saves/${STEAM_A}/singleplayer`, "a file where the folder should be");

        await expect(adoptLocalProfile(STEAM_A)).rejects.toThrow();

        expect(fs.existsSync(file(`saves/${STEAM_A}/settings/lobby.json`))).toBe(false);
    });

    describe("suspended missions", () => {
        beforeEach(() => {
            write("saves/local/missions/campaign.json", { from: "local" });
            write("saves/local/missions/campaign.ssf", "local engine save");
        });

        const missionFiles = () => fs.readdirSync(file(`saves/${STEAM_A}/missions`)).sort();

        it("copies one along with the progress it belongs to", async () => {
            await (await load()).initProfile({ steamEdition: true, steamId: STEAM_A });

            expect(missionFiles()).toEqual(["campaign.json", "campaign.ssf"]);
        });

        it("leaves one behind when Steam Cloud delivered its item's progress, and copies the others", async () => {
            write("saves/local/missions/scenario.json", { from: "local" });
            write("saves/local/missions/scenario.ssf", "local engine save");
            write(`saves/${STEAM_A}/singleplayer/campaign.json`, { progress: 5 });

            await (await load()).initProfile({ steamEdition: true, steamId: STEAM_A });

            expect(missionFiles()).toEqual(["scenario.json", "scenario.ssf"]);
            expect(fs.existsSync(file("saves/local/missions/campaign.ssf"))).toBe(true);
        });

        it("doesn't put its engine save beside a suspended mission Steam Cloud delivered", async () => {
            write(`saves/${STEAM_A}/missions/campaign.json`, { from: "cloud" });

            await (await load()).initProfile({ steamEdition: true, steamId: STEAM_A });

            expect(missionFiles()).toEqual(["campaign.json"]);
            expect(read(`saves/${STEAM_A}/missions/campaign.json`)).toEqual({ from: "cloud" });
        });
    });

    it("starts from the defaults, and says so, when the local profile is new", async () => {
        fs.rmSync(file("config"), { recursive: true });
        fs.rmSync(file("saves"), { recursive: true });
        const { initProfile } = await load();

        await initProfile({ steamEdition: true, steamId: STEAM_A });

        expect(read("config/profiles.json")).toEqual({ lastSteamProfile: STEAM_A, localAdoptedBy: STEAM_A });
        expect(read(`profiles/${STEAM_A}/settings.json`)).toMatchObject({ loginAutomatically: true });
        expect(fs.existsSync(file(`saves/${STEAM_A}`))).toBe(false);
        expect(state.info).toContain(`The local profile has nothing to copy into the ${STEAM_A} profile, which starts from the defaults`);
    });

    it("counts any one of the local profile's files as something to copy", async () => {
        fs.rmSync(file("config"), { recursive: true });
        const { initProfile } = await load();

        await initProfile({ steamEdition: true, steamId: STEAM_A });

        expect(state.info).toContain(`Copied the local profile into the ${STEAM_A} profile`);
    });
});
