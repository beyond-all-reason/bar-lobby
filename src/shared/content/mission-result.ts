// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// How a played mission ended, as the client reads it back from the game once the game has closed. The game
// keeps no file of its own for this: the engine's replay of the game records who won and when, and the Lua
// message the mission's variables were sent in.

import type { MissionOutcome } from "./campaign-progress";
import type { SaveChange, SaveVariables } from "./save";

// What a game that ended says of the mission played in it.
export type MissionResult = {
    outcome: MissionOutcome;
    // How long the mission took in game time, which pausing doesn't add to. Left out when the replay doesn't say.
    durationMs?: number;
    // The campaign variables the mission reported as it ended, won or lost. Left out when it reported none.
    variables?: SaveVariables;
};

/**
 * What main tells the renderer once a mission's game has closed. `result` is left out when the game closed
 * without the mission being won or lost: the player quit, or saved and left, or the game crashed. Nothing is
 * recorded for such a game.
 */
export type MissionEnded = {
    item: SaveChange["item"];
    missionId: string;
    result?: MissionResult;
};

/**
 * Whether the player won, from the allyteams the game ended with as winners. A game that ends with no winner
 * is not a result: that is how a mission that failed to load ends, and how a game nobody won does.
 */
export function outcomeOf(winningAllyTeams: readonly number[], playerAllyTeam: number): MissionOutcome | undefined {
    if (winningAllyTeams.length === 0) {
        return undefined;
    }

    return winningAllyTeams.includes(playerAllyTeam) ? "victory" : "failure";
}
