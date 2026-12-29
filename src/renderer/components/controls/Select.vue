<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Control class="select" v-bind="$props">
        <Dropdown
            v-bind="$props"
            :filterPlaceholder="t('lobby.components.controls.select.search')"
            :autoFilterFocus="true"
            :autoOptionFocus="true"
            :resetFilterOnHide="true"
            @update:modelValue="handleEvent"
        >
            <slot />
        </Dropdown>
    </Control>
</template>

<script lang="ts" setup>
import Dropdown, { DropdownProps } from "primevue/dropdown";

import Control from "@renderer/components/controls/Control.vue";
import { useTypedI18n } from "@renderer/i18n";
const { t } = useTypedI18n();

export interface Props extends DropdownProps {
    disabled?: boolean;
    label?: string;
}

defineProps<Props>();

const emit = defineEmits(["update:modelValue"]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function handleEvent(value: any) {
    emit("update:modelValue", value);
}
</script>

<style lang="scss">
.select {
    align-self: center;
    width: 100%;
    overflow: hidden;
}
.p-dropdown {
    display: inline-flex;
    flex-direction: row;
    align-items: center;
    padding: var(--space-sm) var(--space-md);
    width: 100%;
    overflow: hidden;
    &-panel {
        background: var(--bg);
        border: 1px solid var(--line-strong);
        transform: translateX(-1px);
        box-sizing: content-box;
        z-index: 15;
        .p-inputtext {
            border: none;
            border-bottom: 1px solid var(--line-strong);
            background: var(--bg-2);
            padding: var(--space-sm) var(--space-md);
        }
    }
    &-empty-message,
    &-item {
        color: var(--text-primary);
        padding: var(--space-sm) var(--space-md);
    }
    &-item:hover,
    &-item.p-highlight,
    &-item.p-focus {
        color: var(--text-inverse);
        background: var(--surface-inverse);
        text-shadow: none;
    }
    &-filter-icon {
        right: 10px;
    }
    &.p-inputwrapper {
        gap: var(--space-md);
    }
}
</style>
