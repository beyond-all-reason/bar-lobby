<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Control class="options">
        <SelectButton v-bind="$attrs">
            <template v-for="(_, name) in $slots" #[name]="slotProps">
                <slot :name="name" v-bind="slotProps ?? {}" />
            </template>
        </SelectButton>
    </Control>
</template>

<script lang="ts" setup>
//https://primefaces.org/primevue/selectbutton

import SelectButton from "primevue/selectbutton";

import Control from "@renderer/components/controls/Control.vue";
</script>

<style lang="scss" scoped>
.options {
    align-items: unset;
    &:hover {
        background-color: var(--surface-2);
        border-color: var(--line-subtle);
    }
}
:deep(.p-selectbutton) {
    display: flex;
    flex-direction: row;
    gap: var(--space-xxs);
    .p-button {
        height: 100%;
        padding: 0 var(--space-sm);
        position: relative;
        flex-grow: 1;
        &:not(:last-child) {
            box-shadow: 1px 0 0 0 var(--highlight-2);
            z-index: 2;
        }
        &:not(.p-highlight) {
            background: var(--scrim-1);
            color: var(--text-secondary);
        }
    }
    .p-highlight,
    .p-button:hover {
        background: var(--surface-1);
        color: var(--text-primary);
        text-shadow: 1px 1px 0 var(--shadow-3);
    }
}
</style>
