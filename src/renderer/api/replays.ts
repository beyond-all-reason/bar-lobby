// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { Replay } from "@main/replays/replay";
import { ipcCall } from "@renderer/api/ipc-call";

export const replaysApi = {
    sync: (fileNames: string[]) => ipcCall("replays:sync", () => window.replays.sync(fileNames)),
    delete: (fileName: string) => ipcCall("replays:delete", () => window.replays.delete(fileName)),
    searchOnlineByPlayer: (username: string, limit: number) => ipcCall("replays:searchOnlineByPlayer", () => window.replays.searchOnlineByPlayer(username, limit)),
    getOnline: (replayId: string) => ipcCall("replays:getOnline", () => window.replays.getOnline(replayId)),
    onReplayCached: (handler: (replay: Replay) => void) => window.replays.onReplayCached(handler),
    onReplayDeleted: (handler: (filename: string) => void) => window.replays.onReplayDeleted(handler),
    onHighlightOpened: (handler: (fileNames: string[]) => void) => window.replays.onHighlightOpened(handler),
};
