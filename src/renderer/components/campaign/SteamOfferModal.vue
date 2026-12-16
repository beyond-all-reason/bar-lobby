<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
What campaign select shows in an edition without official content: that the campaign is coming to Steam, and one
button, to leave. It announces only: nothing here leads out of the client. It is the client's ordinary dialog, built
from the stock modal and button, because players without the campaign's own look are the ones who see it.
-->

<template>
    <Modal :modelValue="shown" :title="t('lobby.campaignFlow.steamKicker')" @update:modelValue="onModal">
        <div class="announcement flex-col gap-lg">
            <h5 class="heading">{{ t("lobby.campaignFlow.steamTitle") }}</h5>
            <p>{{ t("lobby.campaignFlow.steamPitch") }}</p>
            <Button @click="emit('leave')">{{ t("lobby.campaignFlow.mainMenu") }}</Button>
        </div>
    </Modal>
</template>

<script lang="ts" setup>
import { onActivated, onDeactivated, ref } from "vue";
import Modal from "@renderer/components/common/Modal.vue";
import Button from "@renderer/components/controls/Button.vue";
import { useTypedI18n } from "@renderer/i18n";

const { t } = useTypedI18n();
const emit = defineEmits<{ leave: [] }>();

// The campaign's view is kept alive, and the dialog is drawn outside it: it is up only while the view is on screen.
const shown = ref(true);
onActivated(() => (shown.value = true));
onDeactivated(() => (shown.value = false));

// There is nothing behind the dialog to go back to, so closing it leaves as well.
function onModal(open: boolean) {
    if (!open) emit("leave");
}
</script>

<style lang="scss" scoped>
.announcement {
    width: calc(var(--space-5xl) * 8);
}

.heading {
    font-weight: var(--font-weight-semibold);
}
</style>
