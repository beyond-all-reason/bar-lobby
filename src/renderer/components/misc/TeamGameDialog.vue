<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!-- Dev mode, from the debug sidebar: a git checkout of the team's game, kept up to date. -->
<template>
    <Modal :title="t('lobby.components.misc.teamGameDialog.title')">
        <div class="gridform">
            <div>{{ t("lobby.components.misc.teamGameDialog.repository") }}</div>
            <Textbox
                class="field"
                :modelValue="repository"
                :disabled="teamGameStore.updating"
                @update:modelValue="(teamGameRepository: string) => settingsLogic.update({ teamGameRepository })"
            />

            <div>{{ t("lobby.components.misc.teamGameDialog.branch") }}</div>
            <Textbox
                class="field"
                :modelValue="settingsStore.teamGameBranch"
                :disabled="teamGameStore.updating"
                @update:modelValue="(teamGameBranch: string) => settingsLogic.update({ teamGameBranch })"
            />

            <Button class="slim" :disabled="teamGameStore.updating || !settingsStore.teamGameBranch" @click="teamGameLogic.update()">
                {{
                    teamGameStore.updating
                        ? t("lobby.components.misc.teamGameDialog.updating")
                        : t("lobby.components.misc.teamGameDialog.update")
                }}
            </Button>
            <div class="flex-col gap-sm">
                <small v-if="progressText">{{ progressText }}</small>
                <small v-else-if="status?.commit" class="commit"
                    >{{ TEAM_GAME_FOLDER }} {{ status.commit.hash }} {{ status.commit.subject }}</small
                >
                <small v-else-if="status && !status.present">{{ t("lobby.components.misc.teamGameDialog.notInstalled") }}</small>
                <small v-if="failure" class="error">{{
                    t(teamGameLogic.failureKey(failure.reason), { details: failure.details ?? "" })
                }}</small>
                <small v-if="teamGameStore.tilesetError" class="error">{{
                    t("lobby.components.misc.teamGameDialog.tilesetMissing", { details: teamGameStore.tilesetError })
                }}</small>
                <small>{{ t("lobby.components.misc.teamGameDialog.replacesEdits", { folder: TEAM_GAME_FOLDER }) }}</small>
            </div>
        </div>
    </Modal>
</template>

<script lang="ts" setup>
import { computed, onMounted } from "vue";
import Modal from "@renderer/components/common/Modal.vue";
import Button from "@renderer/components/controls/Button.vue";
import Textbox from "@renderer/components/controls/Textbox.vue";
import { useTypedI18n } from "@renderer/i18n";
import { settingsLogic } from "@renderer/logic/settings";
import { teamGameLogic } from "@renderer/logic/team-game";
import { settingsStore } from "@renderer/store/settings.store";
import { teamGameStore } from "@renderer/store/team-game.store";
import { DEFAULT_TEAM_GAME_REPOSITORY, TEAM_GAME_FOLDER } from "@shared/team-game";

const { t } = useTypedI18n();

// An empty setting updates from the team's repository, so the field shows it.
const repository = computed(() => settingsStore.teamGameRepository || DEFAULT_TEAM_GAME_REPOSITORY);
const status = computed(() => teamGameStore.status);
const failure = computed(() => teamGameStore.failure);

const progressText = computed(() => {
    const progress = teamGameStore.progress;
    if (!teamGameStore.updating || !progress) return "";
    const step = t(teamGameLogic.stepKey(progress.step));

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
