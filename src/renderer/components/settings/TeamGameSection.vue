<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!-- Rows of the Client tab's grid: a git checkout of the team's game, kept up to date. -->
<template>
    <div>{{ t("lobby.navbar.settings.teamGame.repository") }}</div>
    <Textbox
        class="field"
        :modelValue="settingsStore.teamGameRepository"
        :disabled="teamGameStore.updating"
        @update:modelValue="(teamGameRepository: string) => settingsLogic.update({ teamGameRepository })"
    />

    <div>{{ t("lobby.navbar.settings.teamGame.branch") }}</div>
    <Textbox
        class="field"
        :modelValue="settingsStore.teamGameBranch"
        :disabled="teamGameStore.updating"
        @update:modelValue="(teamGameBranch: string) => settingsLogic.update({ teamGameBranch })"
    />

    <Button
        class="slim"
        :disabled="teamGameStore.updating || !settingsStore.teamGameRepository || !settingsStore.teamGameBranch"
        @click="teamGameLogic.update(settingsStore.teamGameRepository, settingsStore.teamGameBranch)"
    >
        {{ teamGameStore.updating ? t("lobby.navbar.settings.teamGame.updating") : t("lobby.navbar.settings.teamGame.update") }}
    </Button>
    <div class="flex-col gap-sm">
        <small v-if="progressText">{{ progressText }}</small>
        <small v-else-if="status?.commit" class="commit">{{ TEAM_GAME_FOLDER }} {{ status.commit.hash }} {{ status.commit.subject }}</small>
        <small v-else-if="status && !status.present">{{ t("lobby.navbar.settings.teamGame.notInstalled") }}</small>
        <small v-if="failure" class="error">{{ t(teamGameLogic.failureKey(failure.reason), { details: failure.details ?? "" }) }}</small>
        <small v-if="teamGameStore.tilesetError" class="error">{{
            t("lobby.navbar.settings.teamGame.tilesetMissing", { details: teamGameStore.tilesetError })
        }}</small>
        <small>{{ t("lobby.navbar.settings.teamGame.replacesEdits", { folder: TEAM_GAME_FOLDER }) }}</small>
    </div>
</template>

<script lang="ts" setup>
import { computed, onMounted } from "vue";
import Button from "@renderer/components/controls/Button.vue";
import Textbox from "@renderer/components/controls/Textbox.vue";
import { useTypedI18n, type TranslationKey } from "@renderer/i18n";
import { settingsLogic } from "@renderer/logic/settings";
import { teamGameLogic } from "@renderer/logic/team-game";
import { settingsStore } from "@renderer/store/settings.store";
import { teamGameStore } from "@renderer/store/team-game.store";
import { TEAM_GAME_FOLDER } from "@shared/team-game";

const { t } = useTypedI18n();

const status = computed(() => teamGameStore.status);
const failure = computed(() => teamGameStore.failure);

const progressText = computed(() => {
    const progress = teamGameStore.progress;
    if (!teamGameStore.updating || !progress) return "";
    const step = t(`lobby.navbar.settings.teamGame.steps.${progress.step}` as TranslationKey);

    return progress.line ? `${step}: ${progress.line}` : step;
});

onMounted(() => void teamGameLogic.loadStatus());
</script>

<style lang="scss" scoped>
.field {
    width: 100%;
}
.commit {
    font-family: monospace;
}
.error {
    color: #ff6b6b;
}
</style>
