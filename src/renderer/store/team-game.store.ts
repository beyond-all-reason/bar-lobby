// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { reactive, readonly } from "vue";
import type { TeamGameFailure, TeamGameProgress, TeamGameStatus } from "@shared/team-game";

// Kept outside the Settings modal, so an update survives closing it.
const state = reactive({
    status: undefined,
    updating: false,
    progress: undefined,
    failure: undefined,
    tilesetError: undefined,
} as {
    status: TeamGameStatus | undefined;
    updating: boolean;
    progress: TeamGameProgress | undefined;
    failure: { reason: TeamGameFailure; details?: string } | undefined;
    tilesetError: string | undefined;
});

export const teamGameStore = readonly(state);

export const teamGameActions = {
    statusLoaded(status: TeamGameStatus) {
        state.status = status;
    },
    started() {
        state.updating = true;
        state.progress = undefined;
        state.failure = undefined;
        state.tilesetError = undefined;
    },
    progressed(progress: TeamGameProgress) {
        state.progress = progress;
    },
    finished(status: TeamGameStatus, tilesetError?: string) {
        state.updating = false;
        state.status = status;
        state.tilesetError = tilesetError;
    },
    failed(reason: TeamGameFailure, details?: string) {
        state.updating = false;
        state.failure = { reason, details };
    },
};
