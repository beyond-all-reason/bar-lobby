// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { ipcCall } from "@renderer/api/ipc-call";

export const engineApi = {
    listAvailableVersions: () => ipcCall("engine:listAvailableVersions", () => window.engine.listAvailableVersions()),
    downloadEngine: (version?: string) => ipcCall("engine:downloadEngine", () => window.engine.downloadEngine(version)),
};
