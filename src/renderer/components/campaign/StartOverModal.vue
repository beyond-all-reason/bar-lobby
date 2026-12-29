<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Says why a campaign or tutorial mission can't be played with the save it has, and offers to delete that save. Once it
is gone, `startedOver` says so. Up for as long as an item is given.
-->

<template>
    <Modal :modelValue="!!item" :title="title" @update:modelValue="(open) => !open && emit('close')">
        <div v-if="item" class="content flex-col gap-lg">
            <p v-if="problem">{{ t(problem) }}</p>
            <p v-if="error" class="error">{{ t(error) }}</p>
            <div class="flex-row gap-md">
                <Button class="red" :disabled="deleting" @click="startOver(item)">{{ t("lobby.singleplayer.content.startOver") }}</Button>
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
import { singleplayerLogic } from "@renderer/logic/singleplayer";
import type { SingleplayerCampaign, SingleplayerScenario } from "@shared/content/singleplayer";

type Item = SingleplayerCampaign | SingleplayerScenario;

const props = defineProps<{ item?: Item }>();
const emit = defineEmits<{ close: []; startedOver: [] }>();

const { t } = useTypedI18n();
const text = useContentText();

const title = computed(() => {
    if (!props.item) return "";
    return text(props.item.kind === "campaign" ? props.item.config.titleKey : props.item.manifest.titleKey, props.item.language);
});
const problem = computed(() => props.item && singleplayerLogic.saveProblem(props.item));

const deleting = ref(false);
const error = ref<TranslationKey>();

async function startOver(item: Item) {
    deleting.value = true;
    error.value = undefined;
    try {
        error.value = await singleplayerLogic.deleteSave(item.kind, item);
    } finally {
        deleting.value = false;
    }
    // Closed meanwhile, nothing is started. The save may be gone even where main reports a failure after that.
    if (props.item !== item || singleplayerLogic.saveProblem(item)) return;
    emit("startedOver");
    emit("close");
}

watch(
    () => props.item,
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
