// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { ipcCall } from "@renderer/api/ipc-call";

export const configApi = {
    getConfig: () => ipcCall("config:get", () => window.config.getConfig()),
    fetchConfig: () => ipcCall("config:fetch", () => window.config.fetchConfig()),
};
