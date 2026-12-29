<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Asks before a mission is started from the beginning over a saved game, which the launch deletes. The question is about
the mission on show, so it is dropped when the flow moves or its view is left.
-->

<template>
    <Modal :modelValue="shown" :title="t('lobby.campaignFlow.startMission')" @update:modelValue="onModal">
        <div v-if="savedGame" class="flex-col gap-lg">
            <p>{{ t("lobby.singleplayer.content.suspended.savedAt", { date: new Date(savedGame.savedAt).toLocaleString() }) }}</p>
            <p>{{ t("lobby.singleplayer.content.suspended.discardWarning") }}</p>
            <div class="flex-row gap-md">
                <Button class="red" @click="campaignFlowLogic.confirmStart()">{{
                    t("lobby.singleplayer.content.suspended.playFromStart")
                }}</Button>
                <Button @click="campaignFlowLogic.cancelStart()">{{ t("lobby.singleplayer.content.suspended.cancel") }}</Button>
            </div>
        </div>
    </Modal>
</template>

<script lang="ts" setup>
import { computed, onDeactivated, watch } from "vue";
import Modal from "@renderer/components/common/Modal.vue";
import Button from "@renderer/components/controls/Button.vue";
import { useTypedI18n } from "@renderer/i18n";
import { campaignFlow, campaignFlowLogic, savedGame } from "@renderer/logic/campaign-flow";

const { t } = useTypedI18n();

const shown = computed(() => !!campaignFlow.confirmingDiscard && !!savedGame.value);

function onModal(open: boolean) {
    if (!open) campaignFlowLogic.cancelStart();
}

watch(
    () => [campaignFlow.step, campaignFlow.missionId, campaignFlow.campaign, campaignFlow.tutorial],
    () => campaignFlowLogic.cancelStart()
);
onDeactivated(() => campaignFlowLogic.cancelStart());
</script>
