<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The tutorial offer on campaign select: the tutorial's name, a line about it, and two buttons: start the training, or
skip it.
-->

<template>
    <OfferPlate
        :kicker="t('lobby.campaignFlow.tutorialKicker')"
        :name="t('lobby.campaignFlow.tutorialTitle')"
        :body="t('lobby.campaignFlow.tutorialPitch')"
    >
        <ActionButton kind="neutral" @click="emit('skip')">{{ t("lobby.campaignFlow.skipTutorial") }}</ActionButton>
        <UiTenebriumButton @click="emit('start')">{{ t("lobby.campaignFlow.openTutorial") }}</UiTenebriumButton>
    </OfferPlate>
</template>

<script lang="ts" setup>
import ActionButton from "@renderer/components/campaign/ActionButton.vue";
import OfferPlate from "@renderer/components/campaign/OfferPlate.vue";
import UiTenebriumButton from "@renderer/components/ui/UiTenebriumButton.vue";
import { useTypedI18n } from "@renderer/i18n";

const { t } = useTypedI18n();
const emit = defineEmits<{ start: []; skip: [] }>();
</script>
