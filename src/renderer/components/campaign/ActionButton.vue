<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The campaign screens' buttons: the primary action, and a quieter neutral one. Structure only; every value is a token.
-->

<template>
    <button class="action-button" :class="kind" type="button" :disabled="disabled"><slot /></button>
</template>

<script lang="ts" setup>
withDefaults(defineProps<{ kind?: "primary" | "neutral"; disabled?: boolean }>(), { kind: "primary", disabled: false });
</script>

<style lang="scss" scoped>
.action-button {
    min-height: var(--campaign-action-height);
    padding: 0 var(--campaign-button-pad-x);
    border: var(--campaign-button-edge-width) solid var(--_edge);
    background: var(--_fill);
    color: var(--_label);
    font-family: var(--campaign-button-font);
    font-size: var(--campaign-action-size);
    font-weight: var(--campaign-action-weight);
    letter-spacing: var(--campaign-kicker-tracking);
    text-transform: uppercase;
    white-space: nowrap;
    cursor: pointer;
    &:disabled {
        opacity: var(--main-menu-disabled-opacity);
        cursor: default;
    }
}

.primary {
    --_fill: var(--campaign-primary-fill);
    --_edge: var(--campaign-primary-edge);
    --_label: var(--campaign-primary-label);
    &:hover:not(:disabled) {
        --_fill: var(--campaign-primary-fill-hover);
    }
}

.neutral {
    --_fill: var(--campaign-button-fill);
    --_edge: var(--campaign-button-edge);
    --_label: var(--campaign-button-label);
    &:hover:not(:disabled) {
        --_label: var(--campaign-button-label-hover);
    }
}
</style>
