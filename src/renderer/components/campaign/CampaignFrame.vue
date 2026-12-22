<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
What the campaign screens share once a track is open, laid out on the design's stage: dark bands along the top and
bottom edges, the title plate at the top, the leave button with its key hint at the top left, and at the bottom
right the difficulty and the screen's main action. The necklace along the bottom is not the frame's: it outlasts the
screens (see CampaignNecklace). The screen's own content goes in the
default slot; `above` and `below` take more buttons round the main action, `action` the main action itself.
Structure only; every value is a token.
-->

<template>
    <div class="campaign-frame">
        <div class="band top" aria-hidden="true"></div>
        <div class="band bottom" aria-hidden="true"></div>

        <UiTitlePlate class="title" :small="small" :large="large" />

        <slot />

        <div class="leave">
            <UiButton type="neutral" size="small" @click="emit('leave')">{{ leaveLabel }}</UiButton>
            <UiKeyHint>{{ t("lobby.campaignFlow.keyEsc") }}</UiKeyHint>
        </div>

        <div class="actions">
            <slot name="above" />
            <UiDropdown v-if="chosen" class="difficulty" :title="t('lobby.campaignFlow.changeDifficulty')" @click="cycleDifficulty">
                {{ t("lobby.campaignFlow.difficultyPlayed", { difficulty: t(singleplayerLogic.difficultyName(chosen)) }) }}
                <template #rank><UiRankDiamonds :rank="rankOf(chosen)" /></template>
            </UiDropdown>
            <div v-if="$slots.action" class="action"><slot name="action" /></div>
            <slot name="below" />
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import { useScreenKeys } from "@renderer/composables/useScreenKeys";
import { useTypedI18n } from "@renderer/i18n";
import { difficulty } from "@renderer/logic/campaign-flow";
import { singleplayerLogic } from "@renderer/logic/singleplayer";
import UiButton from "@renderer/components/ui/UiButton.vue";
import UiDropdown from "@renderer/components/ui/UiDropdown.vue";
import UiKeyHint from "@renderer/components/ui/UiKeyHint.vue";
import UiRankDiamonds from "@renderer/components/ui/UiRankDiamonds.vue";
import UiTitlePlate from "@renderer/components/ui/UiTitlePlate.vue";
import { rankOf } from "@renderer/components/campaign/pearls";

defineProps<{ small: string; large: string; leaveLabel: string }>();
const emit = defineEmits<{ leave: [] }>();

const { t } = useTypedI18n();

useScreenKeys({ Escape: () => emit("leave") });

const chosen = computed(() => difficulty.chosen());

// The kit draws no opened list: a click steps to the next difficulty the mission offers.
function cycleDifficulty() {
    const offered = difficulty.offered();
    if (!offered.length) return;
    const at = chosen.value ? offered.indexOf(chosen.value) : -1;
    difficulty.set(offered[(at + 1) % offered.length]);
}
</script>

<style lang="scss" scoped>
.campaign-frame {
    position: absolute;
    inset: 0;
    pointer-events: none;
}

// The bands run along the window's own edges, from side to side, wherever the frame sits inside it.
.band {
    position: absolute;
    left: var(--pin-left);
    right: var(--pin-left);
    &.top {
        top: var(--pin-top);
        height: var(--campaign-band-top-height);
        background: var(--campaign-band-top);
    }
    &.bottom {
        bottom: var(--pin-top);
        height: var(--campaign-band-bottom-height);
        background: var(--campaign-band-bottom);
    }
}

.leave {
    position: absolute;
    left: var(--campaign-frame-leave-left);
    top: var(--campaign-frame-leave-top);
    display: flex;
    align-items: center;
    gap: var(--campaign-leave-gap);
    pointer-events: auto;
    // At the window's top left corner.
    translate: var(--pin-left) var(--pin-top);
}

// Hanging from the window's top edge.
.campaign-frame > .title {
    translate: 0 var(--pin-top);
}

.actions {
    position: absolute;
    right: var(--campaign-actions-right);
    bottom: var(--campaign-actions-bottom);
    display: flex;
    flex-direction: column;
    gap: var(--campaign-actions-gap);
    width: var(--campaign-actions-width);
    pointer-events: auto;
    // At the window's bottom right corner.
    translate: var(--pin-right) var(--pin-bottom);
}

// Every button in the column is as wide as the column.
.actions :deep(:is(.ui-button, .ui-dropdown, .ui-tenebrium-button)) {
    width: 100%;
}

.action :deep(.ui-button) {
    height: var(--campaign-action-height);
}
</style>
