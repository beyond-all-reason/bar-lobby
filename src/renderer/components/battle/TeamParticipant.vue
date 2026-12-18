<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="participant" data-type="participant" @mouseenter.stop="onMouseEnter">
        <slot></slot>
    </div>
</template>

<script lang="ts" setup>
import { audioApi } from "@renderer/audio/audio";

function onMouseEnter() {
    audioApi.play("button-hover");
}
</script>

<style lang="scss" scoped>
.participant {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    padding: var(--space-xs) var(--space-md);
    border-radius: var(--radius-sm);
    background: var(--scrim-1);
    border: 1px solid var(--line-subtle);
    font-size: var(--font-size-20);
    backdrop-filter: blur(5px);
    filter: drop-shadow(2px 2px 2px var(--shadow-4));
    &.dragging {
        pointer-events: auto;
    }
    &:hover {
        background: var(--surface-2);
    }
}
</style>
