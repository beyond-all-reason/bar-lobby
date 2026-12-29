// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { ipcCall } from "@renderer/api/ipc-call";
import type { MissionEnded } from "@shared/content/mission-result";
import type { SaveChange, ReportedResult } from "@shared/content/save";
import type { Difficulty } from "@shared/content/schema/common";
import type { ChosenVersions, SingleplayerItemRef, SingleplayerKind } from "@shared/content/singleplayer";
import type { SuspendedChange } from "@shared/content/suspended-mission";

export const singleplayerApi = {
    // Rescans the content roots, so content added since the last call shows up.
    list: () => ipcCall("singleplayer:list", () => window.singleplayer.list()),
    getSaves: () => ipcCall("singleplayer:getSaves", () => window.singleplayer.getSaves()),
    // Creates a save with nothing played yet. Returns it, or the save the item already has.
    startSave: (kind: SingleplayerKind, { source, rootId, id }: SingleplayerItemRef) => ipcCall("singleplayer:startSave", () => window.singleplayer.startSave(kind, source, rootId, id)),
    // Returns the save as written.
    recordResult: (kind: SingleplayerKind, { source, rootId, id }: SingleplayerItemRef, result: ReportedResult) =>
        ipcCall("singleplayer:recordResult", () => window.singleplayer.recordResult(kind, source, rootId, id, result)),
    // Returns the save as written.
    setDifficulty: (kind: SingleplayerKind, { source, rootId, id }: SingleplayerItemRef, difficulty: Difficulty) =>
        ipcCall("singleplayer:setDifficulty", () => window.singleplayer.setDifficulty(kind, source, rootId, id, difficulty)),
    deleteAllSaves: () => ipcCall("singleplayer:deleteAllSaves", () => window.singleplayer.deleteAllSaves()),
    // A campaign mission names its mission; a scenario or tutorial is one mission.
    launch: (kind: SingleplayerKind, { source, rootId, id }: SingleplayerItemRef, missionId: string | undefined, playerName: string, chosenVersions: ChosenVersions) =>
        ipcCall("singleplayer:launch", () => window.singleplayer.launch(kind, source, rootId, id, missionId, playerName, chosenVersions)),
    // Every change to a save, including ones main made itself. Gives the function that unsubscribes.
    onSaveChanged: (handler: (change: SaveChange) => void) => window.singleplayer.onSaveChanged(handler),
    deleteSave: (kind: SingleplayerKind, { source, rootId, id }: SingleplayerItemRef) => ipcCall("singleplayer:deleteSave", () => window.singleplayer.deleteSave(kind, source, rootId, id)),
    getSuspended: () => ipcCall("singleplayer:getSuspended", () => window.singleplayer.getSuspended()),
    continueMission: (kind: SingleplayerKind, { source, rootId, id }: SingleplayerItemRef) =>
        ipcCall("singleplayer:continueMission", () => window.singleplayer.continueMission(kind, source, rootId, id)),
    deleteSuspended: (kind: SingleplayerKind, { source, rootId, id }: SingleplayerItemRef) =>
        ipcCall("singleplayer:deleteSuspended", () => window.singleplayer.deleteSuspended(kind, source, rootId, id)),
    // Every change to a suspended mission, such as one kept when a game closes. Gives the function that unsubscribes.
    onSuspendedChanged: (handler: (change: SuspendedChange) => void) => window.singleplayer.onSuspendedChanged(handler),
    // Every mission's game once it has closed, with its result if the mission was won or lost. Gives the function that unsubscribes.
    onMissionEnded: (handler: (ended: MissionEnded) => void) => window.singleplayer.onMissionEnded(handler),
};
