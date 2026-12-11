// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { ipcCall } from "@renderer/api/ipc-call";

export const gameApi = {
    getScenarios: (version: string) => ipcCall("game:getScenarios", () => window.game.getScenarios(version)),
    onClosed: (handler: () => void) => window.game.onGameClosed(handler),
};
