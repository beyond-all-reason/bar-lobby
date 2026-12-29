<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Range
        :modelValue="shownScalePercent"
        commitOnRelease
        :min="UI_SCALE_MIN * 100"
        :max="UI_SCALE_MAX * 100"
        :step="UI_SCALE_STEP * 100"
        @preview="(value: number | number[]) => (draggedScalePercent = value as number)"
        @update:modelValue="commitScalePercent"
    />
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import { mainWindowApi } from "@renderer/api/main-window";
import Range from "@renderer/components/controls/Range.vue";
import { settingsLogic } from "@renderer/logic/settings";
import { settingsStore } from "@renderer/store/settings.store";
import { UI_SCALE_MAX, UI_SCALE_MIN, UI_SCALE_STEP } from "@shared/ui-scale";

const scaleRange = ref({ min: 1, max: 1, os: 1 });

// The achievable range moves with the window, so the control has to follow it.
const stopFollowingScaleRange = mainWindowApi.onScaleRangeChanged((range) => (scaleRange.value = range));
onUnmounted(stopFollowingScaleRange);

onMounted(async () => {
    scaleRange.value = await mainWindowApi.getScaleRange();
});

// Null means the user has never set one, and the OS scale is what to start them at.
const uiScalePercent = computed(() => Math.round((settingsStore.uiScale ?? scaleRange.value.os) * 100));

const draggedScalePercent = ref<number | null>(null);
const shownScalePercent = computed(() => draggedScalePercent.value ?? uiScalePercent.value);

function commitScalePercent(value: number | number[]) {
    const percent = Math.round(value as number);

    draggedScalePercent.value = null;
    // Against what the slider showed, not the stored value, which is null until first set.
    if (percent === uiScalePercent.value) return;

    settingsLogic.update({ uiScale: percent / 100 });
}
</script>
