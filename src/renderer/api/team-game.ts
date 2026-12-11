// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { ipcCall } from "@renderer/api/ipc-call";
import type { TeamGameProgress } from "@shared/team-game";

export const teamGameApi = {
    getStatus: () => ipcCall("teamGame:getStatus", () => window.teamGame.getStatus()),
    update: (repository: string, branch: string) => ipcCall("teamGame:update", () => window.teamGame.update(repository, branch)),
    onProgress: (handler: (progress: TeamGameProgress) => void) => window.teamGame.onProgress(handler),
};
