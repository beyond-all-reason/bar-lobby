// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { Replay } from "@main/replays/replay";
import { replaysApi } from "@renderer/api/replays";
import { db } from "@renderer/store/db";
import { replaysActions, replaysStore } from "@renderer/store/replays.store";

export function acknowledgeReplay(fileName: string) {
    replaysActions.acknowledge(fileName);
}

export async function initReplaysLogic() {
    if (replaysStore.isInitialized) {
        console.warn("Replays store is already initialized. Skipping initialization.");
        return;
    }

    // One at a time: the startup sync caches replays in parallel, and two halves of a rejoined game stored
    // concurrently would each miss the other in the duplicate check.
    let storing = Promise.resolve();
    replaysApi.onReplayCached((replay: Replay) => {
        storing = storing.then(() =>
            storeReplay(replay).catch((error) => {
                console.error("Failed to store replay in database:", replay.fileName, error);
            })
        );
    });
    replaysApi.onReplayDeleted((filename: string) => {
        console.debug("Received replay deleted event", filename);
        void db.replays
            .where("fileName")
            .equals(filename)
            .delete()
            .catch((error) => {
                console.error("Failed to delete replay from database:", filename, error);
            });
    });
    replaysApi.onHighlightOpened((fileNames: string[]) => {
        replaysActions.setHighlighted(fileNames);
    });

    await syncReplays();
    replaysActions.initialized();
}

// Leaving a game and rejoining it creates two demo files with the same gameId: keep the longer one.
async function storeReplay(replay: Replay) {
    const conflicting = await db.replays
        .where("gameId")
        .equals(replay.gameId)
        .and((other) => other.fileName !== replay.fileName)
        .first();
    if (conflicting) {
        if (conflicting.gameDurationMs >= replay.gameDurationMs) {
            await replaysApi.delete(replay.fileName);
            return;
        }
        await replaysApi.delete(conflicting.fileName);
        await db.replays.where("fileName").equals(conflicting.fileName).delete();
    }
    await db.replays.put(replay);
}

async function syncReplays() {
    console.debug("Syncing replays");
    const allReplays = await db.replays.toArray();
    // Kick off sync without blocking startup; replaysApi.sync logs any IPC failure.
    void replaysApi.sync(allReplays.map((replay) => replay.fileName)).catch(() => {});
}
