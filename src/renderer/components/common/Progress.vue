<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="progress" :class="{ themed: themed, pulse: pulsating }" :style="percentStr">
        <div class="progress__bar" :style="`height: ${height}px`">
            <div class="progress__current" />
            <div class="progress__text">
                {{ text }}
            </div>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed, watch } from "vue";

const props = withDefaults(
    defineProps<{
        percent: number;
        text?: string;
        themed?: boolean;
        height?: number;
        pulsating?: boolean;
    }>(),
    {
        text: undefined,
        height: 15,
    }
);

const emit = defineEmits<{
    (event: "loaded", percent: number): void;
}>();

const percentStr = computed(() => `--progress: ${props.percent * 100}%`);

watch(
    () => props.percent,
    (newValue, oldValue) => {
        if (oldValue < 1 && newValue >= 1) {
            emit("loaded", props.percent);
        }
    }
);
</script>

<style lang="scss" scoped>
@use "@renderer/styles/_mixins.scss" as *;
.progress {
    --progress: 0%;
    display: flex;
    align-items: center;
    &__bar {
        position: relative;
        width: 100%;
        height: 100%;
        background: var(--surface-2);
        box-shadow: 2px 2px 5px var(--shadow-1);
    }
    &__current {
        width: var(--progress);
        height: 100%;
        background: var(--surface-5);
    }
    &.themed .progress__current {
        background: linear-gradient(
            color-mix(in srgb, var(--data-positive) 50%, transparent) 0%,
            color-mix(in srgb, var(--data-positive) 50%, transparent) 50%,
            color-mix(in srgb, color-mix(in srgb, var(--data-positive) 75%, var(--bg)) 50%, transparent) 51%
        );
        border-top: 1px solid var(--line-emphasis);
        transition: width 300ms cubic-bezier(0.23, 0.29, 0.04, 1);
    }
    &.pulse .progress__current {
        animation: pulse 1s infinite;
    }
    &__text {
        @include fullsize;
        top: 1px;
        left: 0;
        display: flex;
        justify-content: center;
        align-items: center;
        font-size: var(--font-size-14);
    }
}
</style>
