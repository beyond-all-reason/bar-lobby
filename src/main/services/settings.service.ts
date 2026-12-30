// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { CONFIG_PATH, getProfileConfigPath, getProfileId, LOCAL_PROFILE_ID } from "@main/config/app";
import { FileStore } from "@main/json/file-store";
import { deviceSettingsSchema, profileSettingsSchema, settingsSchema, syncedSettingsSchema } from "@main/json/model/settings";
import { isSyncedKey, pickSynced, seedSyncedSettings, SyncedSettingsStore, syncedSettingsPath } from "@main/json/synced-settings";

import { ipcMain } from "@main/typed-ipc";
import { logger } from "@main/utils/logger";
import { overIpc } from "@main/utils/over-ipc";
import type { Static } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import path from "path";

const log = logger("settings.service.ts");

export type Settings = Static<typeof settingsSchema>;

/**
 * config/settings.json holds the machine's settings, and the local profile's preferences as it always has. A
 * Steam profile keeps its own in two files instead, one of them synced by Steam Cloud, and never changes the local
 * profile's.
 */
let deviceStore: FileStore<typeof settingsSchema>;
let steamProfile: { store: FileStore<typeof profileSettingsSchema>; synced: SyncedSettingsStore } | undefined;

const isProfileKey = (key: string) => Object.hasOwn(profileSettingsSchema.properties, key);

async function init() {
    deviceStore = new FileStore<typeof settingsSchema>(path.join(CONFIG_PATH, "settings.json"), settingsSchema);
    await deviceStore.init();
    steamProfile = undefined;
    if (getProfileId() !== LOCAL_PROFILE_ID) {
        const store = new FileStore<typeof profileSettingsSchema>(path.join(getProfileConfigPath(), "settings.json"), profileSettingsSchema);
        await store.init();
        steamProfile = { store, synced: await initSynced(store) };
    }
}

/**
 * Clients from before Steam Cloud kept the synced settings in the profile's own file. They are moved out once the
 * synced file can be used, and one Cloud already delivered wins. Until then they serve for the session, and stay
 * for the next run to move.
 */
async function initSynced(store: FileStore<typeof profileSettingsSchema>): Promise<SyncedSettingsStore> {
    const filePath = syncedSettingsPath(getProfileId());
    const synced = new SyncedSettingsStore(filePath);
    const old = Object.keys(store.model).filter(isSyncedKey);
    if (old.length === 0) {
        await synced.init();

        return synced;
    }

    const oldValues = pickSynced(store.model);
    try {
        await seedSyncedSettings(filePath, oldValues);
    } catch (err) {
        log.error(`Could not move the preferences to ${filePath}; trying again next run`, err);
        Object.assign(synced.model, oldValues);

        return synced;
    }
    if (await synced.init()) {
        for (const key of old) {
            delete (store.model as Record<string, unknown>)[key];
        }
        await store.update({});
    } else {
        Object.assign(synced.model, oldValues);
    }

    return synced;
}

function getSettings(): Settings {
    return steamProfile ? { ...deviceStore.model, ...steamProfile.store.model, ...steamProfile.synced.model } : deviceStore.model;
}

async function updateSettings(data: Partial<Settings>) {
    if (!steamProfile) {
        await deviceStore.update(data);

        return getSettings();
    }
    const device: Record<string, unknown> = {};
    const profile: Record<string, unknown> = {};
    const synced: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
        (isSyncedKey(key) ? synced : isProfileKey(key) ? profile : device)[key] = value;
    }
    if (Object.keys(device).length > 0) {
        await deviceStore.update(device);
    }
    if (Object.keys(profile).length > 0) {
        await steamProfile.store.update(profile);
    }
    if (Object.keys(synced).length > 0) {
        await steamProfile.synced.update(synced);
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
    const defaults: Partial<Settings> = { ...Value.Create(deviceSettingsSchema), ...Value.Create(profileSettingsSchema), ...Value.Create(syncedSettingsSchema), displayId: undefined };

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
