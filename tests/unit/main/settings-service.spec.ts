// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ dir: "", profileId: "local" }));

vi.mock("electron", () => ({}));
vi.mock("@main/typed-ipc", () => ({ ipcMain: { handle: vi.fn() } }));
vi.mock("@main/utils/logger", () => ({ logger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }));
vi.mock("@main/config/app", async () => {
    const p = await import("path");
    const configPath = () => p.join(state.dir, "config");

    return {
        LOCAL_PROFILE_ID: "local",
        get CONFIG_PATH() {
            return configPath();
        },
        getProfileId: () => state.profileId,
        getProfileConfigPath: (id = state.profileId) => (id === "local" ? configPath() : p.join(state.dir, "profiles", id)),
    };
});

const STEAM_A = "76561198000000001";
const deviceFile = () => path.join(state.dir, "config", "settings.json");
const profileFile = (id: string) => path.join(state.dir, "profiles", id, "settings.json");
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
        await settings.updateSettings({ fullscreen: false, sfxVolume: 80, favoriteMaps: ["Map A"] });

        expect(read(deviceFile())).toMatchObject({ fullscreen: false, sfxVolume: 30, language: "de" });
        expect(read(profileFile(STEAM_A))).toMatchObject({ sfxVolume: 80, favoriteMaps: ["Map A"] });
        expect(read(profileFile(STEAM_A))).not.toHaveProperty("fullscreen");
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
