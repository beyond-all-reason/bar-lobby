// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { getProfileConfigPath } from "@main/config/app";
import { FileStore } from "@main/json/file-store";
import { customLobbiesSchema } from "@main/json/model/custom-lobbies";

import { ipcMain } from "@main/typed-ipc";
import path from "path";
import type { Static } from "@sinclair/typebox";

// Opened once the profile is known.
let customLobbiesStore: FileStore<typeof customLobbiesSchema>;

async function init() {
    customLobbiesStore = new FileStore<typeof customLobbiesSchema>(path.join(getProfileConfigPath(), "custom-lobbies.json"), customLobbiesSchema);
    await customLobbiesStore.init();
}

function getCustomLobbies() {
    return customLobbiesStore.model;
}

async function updateCustomLobbies(data: Partial<CustomLobbiesPreferences>) {
    return await customLobbiesStore.update(data);
}

function registerIpcHandlers() {
    ipcMain.handle("customLobbies:get", () => getCustomLobbies());
    ipcMain.handle("customLobbies:update", (_, data: Partial<CustomLobbiesPreferences>) => updateCustomLobbies(data));
}

export type CustomLobbiesPreferences = Static<typeof customLobbiesSchema>;
export const customLobbiesService = {
    init,
    registerIpcHandlers,
};
