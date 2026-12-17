<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Says why a campaign can't be played with the save it has, and offers to delete that save. The campaign then opens as a
new one. Up for as long as a campaign is given.
-->

<template>
    <Modal :modelValue="!!campaign" :title="title" @update:modelValue="(open) => !open && emit('close')">
        <div v-if="campaign" class="content flex-col gap-lg">
            <p v-if="problem">{{ t(problem) }}</p>
            <p v-if="error" class="error">{{ t(error) }}</p>
            <div class="flex-row gap-md">
                <Button class="red" :disabled="deleting" @click="startOver(campaign)">{{
                    t("lobby.singleplayer.content.startOver")
                }}</Button>
                <Button @click="emit('close')">{{ t("lobby.singleplayer.content.suspended.cancel") }}</Button>
            </div>
        </div>
    </Modal>
</template>

<script lang="ts" setup>
import { computed, onDeactivated, ref, watch } from "vue";
import Modal from "@renderer/components/common/Modal.vue";
import Button from "@renderer/components/controls/Button.vue";
import { useContentText } from "@renderer/composables/useContentText";
import { type TranslationKey, useTypedI18n } from "@renderer/i18n";
import { campaignFlowLogic } from "@renderer/logic/campaign-flow";
import { singleplayerLogic } from "@renderer/logic/singleplayer";
import type { SingleplayerCampaign } from "@shared/content/singleplayer";

const props = defineProps<{ campaign?: SingleplayerCampaign }>();
const emit = defineEmits<{ close: [] }>();

const { t } = useTypedI18n();
const text = useContentText();

const title = computed(() => (props.campaign ? text(props.campaign.config.titleKey, props.campaign.language) : ""));
const problem = computed(() => props.campaign && singleplayerLogic.campaignSaveProblem(props.campaign));

const deleting = ref(false);
const error = ref<TranslationKey>();

async function startOver(campaign: SingleplayerCampaign) {
    deleting.value = true;
    error.value = undefined;
    try {
        error.value = await singleplayerLogic.deleteSave("campaign", campaign);
    } finally {
        deleting.value = false;
    }
    // Closed meanwhile, the campaign isn't opened. Its save may be gone even where main reports a failure after that.
    if (props.campaign !== campaign || singleplayerLogic.campaignSaveProblem(campaign)) return;
    emit("close");
    campaignFlowLogic.open(campaign);
}

watch(
    () => props.campaign,
    () => (error.value = undefined)
);
onDeactivated(() => emit("close"));
</script>

<style lang="scss" scoped>
// The messages are a few sentences long.
.content {
    max-width: 600px;
}

.error {
    color: var(--campaign-warning);
}
</style>
