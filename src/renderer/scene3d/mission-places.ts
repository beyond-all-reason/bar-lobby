// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Where each mission is in the planet scene, as the pack's mission files say it: laid over the scene's own table of
// places. Kept apart from the rest of the mission presentation so the scene's loader can use it without bringing
// the branding logic along. See mergeMissionPlaces in @shared/mission-presentation for which wins.

import { infosStore } from "@renderer/store/infos.store";
import { mergeMissionPlaces } from "@shared/mission-presentation";

/** The planet scene's table of places with the mission files' places laid over it. */
export function withMissionPlaces<T extends Record<string, unknown>>(table: T): T {
    return mergeMissionPlaces(table, infosStore.branding?.missions);
}
