// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { CONFIG_PATH, getProfileConfigPath, getProfileId, LOCAL_PROFILE_ID } from "@main/config/app";
import { FileStore } from "@main/json/file-store";
import { deviceSettingsSchema, profileSettingsSchema, settingsSchema } from "@main/json/model/settings";

import { ipcMain } from "@main/typed-ipc";
import { overIpc } from "@main/utils/over-ipc";
import type { Static } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import path from "path";

export type Settings = Static<typeof settingsSchema>;

/**
 * config/settings.json holds the machine's settings, and the local profile's preferences as it always has. A
 * Steam profile keeps its preferences in a file of its own instead, and never changes the local profile's.
 */
let deviceStore: FileStore<typeof settingsSchema>;
let profileStore: FileStore<typeof profileSettingsSchema> | undefined;

const isProfileKey = (key: string) => Object.hasOwn(profileSettingsSchema.properties, key);

async function init() {
    deviceStore = new FileStore<typeof settingsSchema>(path.join(CONFIG_PATH, "settings.json"), settingsSchema);
    await deviceStore.init();
    profileStore = undefined;
    if (getProfileId() !== LOCAL_PROFILE_ID) {
        // Set, so the renderer doesn't fill a new profile's favorites from the map database, which are the local profile's.
        const store = new FileStore<typeof profileSettingsSchema>(path.join(getProfileConfigPath(), "settings.json"), profileSettingsSchema, {
            ...Value.Create(profileSettingsSchema),
            favoriteMaps: [],
        });
        await store.init();
        profileStore = store;
    }
}

function getSettings(): Settings {
    return profileStore ? { ...deviceStore.model, ...profileStore.model } : deviceStore.model;
}

async function updateSettings(data: Partial<Settings>) {
    if (!profileStore) {
        await deviceStore.update(data);

        return getSettings();
    }
    const device: Record<string, unknown> = {};
    const profile: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
        (isProfileKey(key) ? profile : device)[key] = value;
    }
    if (Object.keys(device).length > 0) {
        await deviceStore.update(device);
    }
    if (Object.keys(profile).length > 0) {
        await profileStore.update(profile);
    }

    return getSettings();
}

/**
 * Every setting of this machine and the current profile back to its default, except where the content is
 * installed, the favorite maps, which aren't settings to the player, the language, which a player who
 * chose one shouldn't lose, and what is chosen outside the settings view: the servers, where a change also signs
 * the player out, and what the team game follows. Other profiles keep theirs.
 */
async function resetSettings() {
    const { assetsPath, favoriteMaps, language, useDefaultServer, lobbyServerOverride, customServerList, teamGameRepository, teamGameBranch } = getSettings();
    const kept: Partial<Settings> = { assetsPath, favoriteMaps, language, useDefaultServer, lobbyServerOverride, customServerList, teamGameRepository, teamGameBranch };
    // Value.Create leaves out optional keys, so the window's display is written as unset.
    const defaults: Partial<Settings> = { ...Value.Create(deviceSettingsSchema), ...Value.Create(profileSettingsSchema), displayId: undefined };

    return updateSettings({ ...defaults, ...kept });
}

function registerIpcHandlers() {
    ipcMain.handle("settings:get", () => getSettings());
    ipcMain.handle("settings:update", (_, data: Partial<Settings>) => updateSettings(data));
    ipcMain.handle("settings:reset", () => overIpc(resetSettings, () => "reset_failed"));
}

export const settingsService = {
    init,
    registerIpcHandlers,
    getSettings,
    updateSettings,
    resetSettings,
};
