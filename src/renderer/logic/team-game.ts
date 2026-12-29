// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { teamGameApi } from "@renderer/api/team-game";
import type { TranslationKey } from "@renderer/i18n";
import { fromMain } from "@renderer/logic/from-main";
import { refreshGame, selectGameVersion } from "@renderer/logic/game";
import { gameStore } from "@renderer/store/game.store";
import { teamGameActions, teamGameStore } from "@renderer/store/team-game.store";
import type { TeamGameEditor, TeamGameFailure, TeamGameStep } from "@shared/team-game";

// Keyed on every reason main can give, so a new one does not compile until it has wording.
const failureKeys: Record<TeamGameFailure, TranslationKey> = {
    dev_mode_only: "lobby.logic.teamGame.failures.devModeOnly",
    busy: "lobby.logic.teamGame.failures.busy",
    game_running: "lobby.logic.teamGame.failures.gameRunning",
    invalid_repository: "lobby.logic.teamGame.failures.invalidRepository",
    invalid_branch: "lobby.logic.teamGame.failures.invalidBranch",
    git_missing: "lobby.logic.teamGame.failures.gitMissing",
    git_failed: "lobby.logic.teamGame.failures.gitFailed",
    update_failed: "lobby.logic.teamGame.failures.updateFailed",
    not_installed: "lobby.logic.teamGame.failures.notInstalled",
    launch_failed: "lobby.logic.teamGame.failures.launchFailed",
};

const stepKeys: Record<TeamGameStep, TranslationKey> = {
    clone: "lobby.components.misc.teamGameDialog.steps.clone",
    fetch: "lobby.components.misc.teamGameDialog.steps.fetch",
    reset: "lobby.components.misc.teamGameDialog.steps.reset",
    tileset: "lobby.components.misc.teamGameDialog.steps.tileset",
    rescan: "lobby.components.misc.teamGameDialog.steps.rescan",
};

async function loadStatus() {
    const loaded = await fromMain(() => teamGameApi.getStatus(), failureKeys, "update_failed");
    if ("data" in loaded) teamGameActions.statusLoaded(loaded.data);
}

// Main reads the repository and branch from the settings.
async function update() {
    if (teamGameStore.updating) return;
    teamGameActions.started();
    const stopProgress = teamGameApi.onProgress((progress) => teamGameActions.progressed(progress));
    try {
        const updated = await fromMain(() => teamGameApi.update(), failureKeys, "update_failed");
        if ("reason" in updated) return teamGameActions.failed(updated.reason, updated.details);
        teamGameActions.finished(updated.data.status, updated.data.tilesetError);
        // Refreshing the game list picks a default game; keep the one the player had. The update already
        // happened, so a failed refresh is only logged.
        const selected = gameStore.selectedGameVersion;
        try {
            await refreshGame();
            if (selected) selectGameVersion(gameStore.availableGameVersions.get(selected.gameVersion) ?? gameStore.selectedGameVersion);
        } catch (err) {
            console.error("Failed to refresh games after the team game update:", err);
            selectGameVersion(selected);
        }
    } finally {
        stopProgress();
    }
}

// Undefined once the editor is up, else what went wrong.
async function launchEditor(editor: TeamGameEditor): Promise<{ reason: TeamGameFailure; details?: string } | undefined> {
    const launched = await fromMain(() => teamGameApi.launchEditor(editor), failureKeys, "launch_failed");

    return "reason" in launched ? launched : undefined;
}

function failureKey(reason: TeamGameFailure): TranslationKey {
    return failureKeys[reason];
}

function stepKey(step: TeamGameStep): TranslationKey {
    return stepKeys[step];
}

export const teamGameLogic = { loadStatus, update, launchEditor, failureKey, stepKey };
