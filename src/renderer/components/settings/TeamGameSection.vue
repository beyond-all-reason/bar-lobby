<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!-- Rows of the Client tab's grid: a git checkout of the team's game, kept up to date. -->
<template>
    <div class="section-header">{{ t("lobby.navbar.settings.teamGame.title") }}</div>

    <div>{{ t("lobby.navbar.settings.teamGame.repository") }}</div>
    <Textbox v-model="repository" class="field" :disabled="updating" />

    <div>{{ t("lobby.navbar.settings.teamGame.branch") }}</div>
    <Textbox v-model="branch" class="field" :disabled="updating" />

    <Button class="slim" :disabled="updating || !repository || !branch" @click="update">{{
        updating ? t("lobby.navbar.settings.teamGame.updating") : t("lobby.navbar.settings.teamGame.update")
    }}</Button>
    <div class="flex-col gap-sm">
        <small v-if="progressText">{{ progressText }}</small>
        <small v-else-if="status?.commit" class="commit">{{ TEAM_GAME_FOLDER }} {{ status.commit.hash }} {{ status.commit.subject }}</small>
        <small v-else-if="status && !status.present">{{ t("lobby.navbar.settings.teamGame.notInstalled") }}</small>
        <small v-if="failure" class="error">{{ failure }}</small>
        <small v-if="tilesetError" class="error">{{ t("lobby.navbar.settings.teamGame.tilesetMissing", { details: tilesetError }) }}</small>
        <small>{{ t("lobby.navbar.settings.teamGame.replacesEdits", { folder: TEAM_GAME_FOLDER }) }}</small>
    </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import Button from "@renderer/components/controls/Button.vue";
import Textbox from "@renderer/components/controls/Textbox.vue";
import { teamGameApi } from "@renderer/api/team-game";
import { useTypedI18n, type TranslationKey } from "@renderer/i18n";
import { settingsLogic } from "@renderer/logic/settings";
import { settingsStore } from "@renderer/store/settings.store";
import { refreshGameStore } from "@renderer/store/game.store";
import { TEAM_GAME_FOLDER, type TeamGameProgress, type TeamGameStatus } from "@shared/team-game";
import type { IpcResult } from "@shared/ipc-result";

const { t } = useTypedI18n();

const repository = ref(settingsStore.teamGameRepository);
const branch = ref(settingsStore.teamGameBranch);
const status = ref<TeamGameStatus>();
const progress = ref<TeamGameProgress>();
const updating = ref(false);
const failure = ref("");
const tilesetError = ref("");

const progressText = computed(() => {
    if (!updating.value || !progress.value) return "";
    const step = t(`lobby.navbar.settings.teamGame.steps.${progress.value.step}` as TranslationKey);

    return progress.value.line ? `${step}: ${progress.value.line}` : step;
});

function failureText(result: Extract<IpcResult<unknown>, { status: "failed" }>) {
    return t(`lobby.navbar.settings.teamGame.failures.${result.reason}` as TranslationKey, { details: result.details ?? "" });
}

async function loadStatus() {
    const result = await teamGameApi.getStatus();
    if (result.status === "success") status.value = result.data;
}

async function update() {
    updating.value = true;
    failure.value = "";
    tilesetError.value = "";
    progress.value = undefined;
    try {
        const result = await teamGameApi.update(repository.value, branch.value);
        // Keep the last good values when the input itself is refused.
        if (result.status === "success" || !result.reason.startsWith("invalid_")) {
            settingsLogic.update({ teamGameRepository: repository.value, teamGameBranch: branch.value });
        }
        if (result.status === "failed") {
            failure.value = failureText(result);
            return;
        }
        status.value = result.data.status;
        tilesetError.value = result.data.tilesetError ?? "";
        await refreshGameStore();
    } catch (err) {
        failure.value = t("lobby.navbar.settings.teamGame.failures.update_failed", {
            details: err instanceof Error ? err.message : String(err),
        });
    } finally {
        updating.value = false;
    }
}

let stopProgress: (() => void) | undefined;
onMounted(() => {
    stopProgress = teamGameApi.onProgress((p) => (progress.value = p));
    void loadStatus();
});
onUnmounted(() => stopProgress?.());
</script>

<style lang="scss" scoped>
// Settings.vue's scoped rule does not reach a child's fragment roots.
.section-header {
    grid-column: 1 / -1;
    margin-top: 8px;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    opacity: 0.5;
    border-bottom: 1px solid rgba(255, 255, 255, 0.15);
    padding-bottom: 4px;
}
.error {
    color: #ff6b6b;
}
.field {
    width: 100%;
}
.commit {
    font-family: monospace;
}
</style>
