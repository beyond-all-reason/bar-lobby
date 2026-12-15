// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { CustomLobbiesPreferences } from "@main/services/custom-lobbies.service";
import { ipcCall } from "@renderer/api/ipc-call";

export const customLobbiesApi = {
    get: () => ipcCall("customLobbies:get", () => window.customLobbies.get()),
    update: (data: Partial<CustomLobbiesPreferences>) => ipcCall("customLobbies:update", () => window.customLobbies.update(data)),
};
