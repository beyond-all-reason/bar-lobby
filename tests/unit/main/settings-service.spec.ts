// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ dir: "", profileId: "local", errors: [] as string[] }));

vi.mock("electron", () => ({}));
vi.mock("@main/typed-ipc", () => ({ ipcMain: { handle: vi.fn() } }));
vi.mock("@main/utils/logger", () => ({ logger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: (text: string) => state.errors.push(text) }) }));
vi.mock("@main/config/app", async () => {
    const p = await import("path");
    const configPath = () => p.join(state.dir, "config");

    return {
        LOCAL_PROFILE_ID: "local",
        get CONFIG_PATH() {
            return configPath();
        },
        getProfileId: () => state.profileId,
        getSyncedSettingsPath: (id = state.profileId) => p.join(state.dir, "saves", id, "settings"),
        getProfileConfigPath: (id = state.profileId) => (id === "local" ? configPath() : p.join(state.dir, "profiles", id)),
    };
});

const STEAM_A = "76561198000000001";
const deviceFile = () => path.join(state.dir, "config", "settings.json");
const profileFile = (id: string) => path.join(state.dir, "profiles", id, "settings.json");
const syncedFile = (id: string) => path.join(state.dir, "saves", id, "settings", "lobby.json");
const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
};
const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf-8"));

async function load(profileId: string) {
    state.profileId = profileId;
    vi.resetModules();
    const { settingsService } = await import("@main/services/settings.service");
    await settingsService.init();

    return settingsService;
}

beforeEach(() => {
    state.dir = fs.mkdtempSync(path.join(os.tmpdir(), "bar-settings-"));
    state.errors = [];
});

afterEach(() => {
    fs.rmSync(state.dir, { recursive: true, force: true });
});

describe("settings", () => {
    it("keeps everything in one file for the local profile, with favorites left unset", async () => {
        const settings = await load("local");

        await settings.updateSettings({ fullscreen: false, sfxVolume: 30 });

        expect(read(deviceFile())).toMatchObject({ fullscreen: false, sfxVolume: 30 });
        expect(settings.getSettings().favoriteMaps).toBeUndefined();
        expect(fs.existsSync(path.join(state.dir, "profiles"))).toBe(false);
    });

    it("keeps a Steam profile's preferences apart and leaves the local profile's alone", async () => {
        await (await load("local")).updateSettings({ sfxVolume: 30, language: "de" });
        const settings = await load(STEAM_A);

        expect(settings.getSettings()).toMatchObject({ sfxVolume: 5, favoriteMaps: [] });
        await settings.updateSettings({ fullscreen: false, loginAutomatically: false, sfxVolume: 80, favoriteMaps: ["Map A"] });

        expect(read(deviceFile())).toMatchObject({ fullscreen: false, sfxVolume: 30, language: "de" });
        expect(read(profileFile(STEAM_A))).toEqual({ loginAutomatically: false, useDefaultServer: true, lobbyServerOverride: "", customServerList: [] });
        expect(read(syncedFile(STEAM_A))).toEqual({ formatVersion: 1, values: { sfxVolume: 80, favoriteMaps: ["Map A"] } });
        expect(settings.getSettings()).toMatchObject({ fullscreen: false, sfxVolume: 80, favoriteMaps: ["Map A"] });
    });

    it("resets the machine's and this profile's settings, keeping the assets path, favorites and language", async () => {
        await (await load("local")).updateSettings({ sfxVolume: 30, language: "de" });
        const settings = await load(STEAM_A);
        await settings.updateSettings({ fullscreen: false, devMode: true, displayId: 2, assetsPath: "D:/assets", sfxVolume: 80, language: "fr", favoriteMaps: ["Map A"] });

        const reset = await settings.resetSettings();

        expect(reset).toMatchObject({ fullscreen: true, devMode: false, assetsPath: "D:/assets", sfxVolume: 5, language: "fr", favoriteMaps: ["Map A"] });
        expect(reset.displayId).toBeUndefined();
        expect(read(deviceFile())).not.toHaveProperty("displayId");
        expect(read(deviceFile())).toMatchObject({ sfxVolume: 30, language: "de" });
    });

    it("keeps the servers and what the team game follows on a reset", async () => {
        const settings = await load(STEAM_A);
        const chosen = {
            useDefaultServer: false,
            lobbyServerOverride: "wss://mine.example.com",
            customServerList: ["wss://mine.example.com"],
            teamGameRepository: "https://example.com/game.git",
            teamGameBranch: "mine",
        };
        await settings.updateSettings(chosen);

        expect(await settings.resetSettings()).toMatchObject(chosen);
    });

    it("resets everything in the one file for the local profile", async () => {
        const settings = await load("local");
        await settings.updateSettings({ musicVolume: 90, assetsPath: "D:/assets", language: "de", favoriteMaps: ["Map A"] });

        await settings.resetSettings();

        expect(read(deviceFile())).toMatchObject({ musicVolume: 5, assetsPath: "D:/assets", language: "de", favoriteMaps: ["Map A"] });
    });
});

describe("preferences synced by Steam Cloud", () => {
    const everything = (settings: Awaited<ReturnType<typeof load>>) => ({ ...settings.getSettings() });

    it("makes no file while everything is at its default, even when all of it is saved", async () => {
        const settings = await load(STEAM_A);
        await settings.updateSettings({ ...everything(settings), fullscreen: false });

        expect(fs.existsSync(syncedFile(STEAM_A))).toBe(false);
    });

    it("drops a setting put back to its default, but keeps the file", async () => {
        const settings = await load(STEAM_A);
        await settings.updateSettings({ sfxVolume: 80, language: "de" });
        await settings.resetSettings();
        expect(read(syncedFile(STEAM_A))).toEqual({ formatVersion: 1, values: { language: "de" } });

        await settings.updateSettings({ language: null });
        expect(read(syncedFile(STEAM_A))).toEqual({ formatVersion: 1, values: {} });
    });

    it("keeps what a newer client of the same format added", async () => {
        write(syncedFile(STEAM_A), JSON.stringify({ formatVersion: 1, values: { theme: "dark", sfxVolume: 20 }, note: "kept" }));
        const settings = await load(STEAM_A);
        expect(settings.getSettings()).toMatchObject({ sfxVolume: 20 });
        expect(settings.getSettings()).not.toHaveProperty("theme");

        await settings.updateSettings({ sfxVolume: 30 });

        expect(read(syncedFile(STEAM_A))).toEqual({ formatVersion: 1, values: { theme: "dark", sfxVolume: 30 }, note: "kept" });
    });

    it.each([
        ["a newer format", JSON.stringify({ formatVersion: 2, values: { sfxVolume: 20 } })],
        ["half a file", '{"formatVersion": 1, "val'],
        ["a value that isn't valid", JSON.stringify({ formatVersion: 1, values: { sfxVolume: 900 } })],
    ])("leaves a file with %s alone, keeps changes for the session, and says so once", async (_case, text) => {
        write(syncedFile(STEAM_A), text);
        const settings = await load(STEAM_A);
        expect(settings.getSettings()).toMatchObject({ sfxVolume: 5 });

        await settings.updateSettings({ sfxVolume: 60 });
        await settings.updateSettings({ sfxVolume: 70 });

        expect(settings.getSettings()).toMatchObject({ sfxVolume: 70 });
        expect(fs.readFileSync(syncedFile(STEAM_A), "utf-8")).toBe(text);
        expect(fs.readdirSync(path.dirname(syncedFile(STEAM_A)))).toEqual(["lobby.json"]);
        expect(state.errors).toEqual([expect.stringContaining(syncedFile(STEAM_A))]);
    });

    describe("moving them out of an older client's file", () => {
        const older = { skipIntro: true, sfxVolume: 40, musicVolume: 5, loginAutomatically: false, endedNormallyFilter: "null", language: "de", favoriteMaps: ["Map A"] };
        beforeEach(() => write(profileFile(STEAM_A), JSON.stringify(older)));

        it("moves the ones that were changed", async () => {
            const settings = await load(STEAM_A);

            expect(settings.getSettings()).toMatchObject(older);
            expect(read(syncedFile(STEAM_A))).toEqual({ formatVersion: 1, values: { skipIntro: true, sfxVolume: 40, language: "de", favoriteMaps: ["Map A"] } });
            expect(read(profileFile(STEAM_A))).toEqual({ loginAutomatically: false, useDefaultServer: true, lobbyServerOverride: "", customServerList: [] });
        });

        it("keeps the file Steam Cloud delivered instead", async () => {
            const cloud = { formatVersion: 1, values: { language: "fr" } };
            write(syncedFile(STEAM_A), JSON.stringify(cloud));
            const settings = await load(STEAM_A);

            expect(settings.getSettings()).toMatchObject({ language: "fr", sfxVolume: 5, favoriteMaps: [], loginAutomatically: false });
            expect(read(syncedFile(STEAM_A))).toEqual(cloud);
            expect(read(profileFile(STEAM_A))).not.toHaveProperty("language");
        });

        it("uses them, and leaves them where they are, while the synced file can't be used", async () => {
            write(syncedFile(STEAM_A), "{ half");
            const settings = await load(STEAM_A);
            await settings.updateSettings({ loginAutomatically: true });

            expect(settings.getSettings()).toMatchObject({ language: "de", sfxVolume: 40 });
            expect(read(profileFile(STEAM_A))).toMatchObject({ language: "de", sfxVolume: 40, loginAutomatically: true });
        });

        it("uses them, and tries again next run, when the synced file can't be written", async () => {
            write(path.join(state.dir, "saves", STEAM_A), "a file where the folder should be");
            const settings = await load(STEAM_A);
            expect(settings.getSettings()).toMatchObject({ language: "de", sfxVolume: 40 });
            expect(read(profileFile(STEAM_A))).toMatchObject({ language: "de" });

            fs.rmSync(path.join(state.dir, "saves", STEAM_A));
            await load(STEAM_A);
            expect(read(syncedFile(STEAM_A)).values).toMatchObject({ language: "de" });
        });
    });
});
