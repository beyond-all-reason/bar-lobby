<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div ref="control" class="control" :class="{ disabled }" @mouseenter="onMouseEnter" @click.self="focus">
        <div v-if="label" class="label" @click="focus">{{ label }}</div>
        <slot />
    </div>
</template>

<script lang="ts" setup>
import { audioApi } from "@renderer/audio/audio";
import { Ref, ref } from "vue";

defineProps<{
    label?: string;
    disabled?: boolean;
}>();

const control: Ref<HTMLElement | null> = ref(null);

function focus() {
    if (control.value) {
        const slotEl = control.value.lastElementChild as HTMLElement | null;
        if (slotEl) {
            slotEl.click();
            slotEl.focus();
        }
    }
}

function onMouseEnter() {
    audioApi.play("button-hover");
}
</script>

<style lang="scss" scoped>
.control {
    display: flex;
    align-self: stretch;
    align-items: center;
    justify-self: flex-start;
    background-color: var(--surface-2);
    border: 1px solid var(--line-subtle);
    &:hover {
        background-color: var(--surface-4);
        border-color: var(--line-strong);
    }
    .label {
        padding: var(--space-sm) var(--space-md);
        border-radius: 0;
        border-right: 1px solid var(--line-subtle);
        align-self: stretch;
        align-items: center;
        justify-content: center;
        display: flex;
        white-space: nowrap;
    }
    &.disabled {
        opacity: 0.5;
        pointer-events: none;
    }
    &.dark {
        background-color: var(--scrim-1);
        border: 1px solid var(--line-subtle);
        &:hover {
            background-color: var(--scrim-2);
            border-color: var(--line-subtle);
        }
    }
}
</style>
