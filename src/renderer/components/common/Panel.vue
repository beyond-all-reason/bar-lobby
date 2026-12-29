<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="panel" :class="{ empty }">
        <div v-if="$slots.header" class="header">
            <slot name="header" />
        </div>

        <div class="content" :style="{ padding: noPadding ? 0 : '30px' }">
            <slot />
        </div>

        <div v-if="$slots.footer" class="footer">
            <slot name="footer" />
        </div>
    </div>
</template>

<script lang="ts" setup>
defineProps<{
    empty?: boolean;
    noPadding?: boolean;
}>();
</script>

<style lang="scss" scoped>
@use "@renderer/styles/_mixins.scss" as *;
.panel {
    position: relative;
    max-height: 100%;
    display: flex;
    flex-direction: column;
    background: linear-gradient(var(--scrim-3), var(--scrim-2), var(--scrim-4));
    backdrop-filter: blur(10px) brightness(1) saturate(2); //doesn't support opacity transition
    border: 1px solid var(--line-strong);
    border-top: 1px solid var(--line-emphasis);
    border-bottom: 1px solid var(--line-strong);
    box-shadow:
        -1px 0 0 var(--shadow-2),
        1px 0 0 var(--shadow-2),
        0 1px 0 var(--shadow-2),
        0 -1px 0 var(--shadow-2),
        inset 0 0 50px var(--highlight-2),
        inset 0 3px 8px var(--highlight-2),
        3px 3px 10px var(--shadow-4);
    &.empty {
        background: transparent;
        backdrop-filter: none;
        border-color: transparent;
        box-shadow: none;
        &:after {
            background: none;
        }
    }
    .content {
        position: relative;
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        min-height: 0;
    }
    .header {
        position: relative;
        width: 100%;
        display: flex;
        flex-direction: row;
        justify-content: space-between;
        width: 100%;
        z-index: 1;
        border-bottom: 1px solid var(--line-subtle);
        :deep(.control.button) {
            align-self: unset;
        }
        :deep(.button) {
            background: transparent;
            border: none;
            box-shadow: none;
            &:hover,
            &.active {
                background: var(--surface-2);
                box-shadow: 0 -1px 0 var(--highlight-2);
            }
        }
    }
}

.panel:after {
    @include fullsize;
    left: 0;
    top: 0;
    background-image: url("/src/renderer/assets/images/squares.png");
    background-size: auto;
    opacity: 0.3;
    mix-blend-mode: overlay; // doesn't support transition
    z-index: -1;
}
</style>
