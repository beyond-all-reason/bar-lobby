<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <PrimeVueTabView v-bind="$attrs" v-model:active-index="internalActiveIndex">
        <template v-for="(_, name) in $slots" #[name]="slotData">
            <slot :name="name" v-bind="slotData || {}" />
        </template>
    </PrimeVueTabView>
</template>

<script lang="ts" setup>
import { computed } from "vue";
// https://primefaces.org/primevue/tabview
import { TabViewProps, TabViewSlots } from "primevue/tabview";
import PrimeVueTabView from "@renderer/components/primevue/PrimeVueTabView.vue";
const props = defineProps<TabViewProps & { activeIndex?: number }>();
defineSlots<TabViewSlots>();
const emit = defineEmits<{
    //(e: "update:modelValue", value: number): void;
    (e: "update:activeIndex", value: number): void;
}>();

const internalActiveIndex = computed({
    get: () => props.activeIndex ?? 0,
    set: (value) => emit("update:activeIndex", value),
});
</script>

<style lang="scss">
.p-tabview {
    max-height: 100%;
    .p-tabview-nav {
        flex-direction: row;
        background: var(--scrim-1);
        border-bottom: 1px solid var(--line-subtle);
        justify-content: space-between;
    }
    .p-tabview-nav-link {
        padding: var(--space-md);
        color: var(--text-muted);
        &:hover {
            color: var(--text-primary);
        }
    }
    .p-tabview-header {
        display: flex;
        justify-content: center;
        overflow: hidden;
        flex-grow: 1;
        &:not(:first-child) {
            box-shadow: inset 1px 0 0 0 var(--highlight-2);
        }
        .p-tabview-nav-link {
            width: 100%;
            display: flex;
            justify-content: center;
        }
        &.close {
            width: unset;
            box-shadow: unset;
        }
    }
    .p-highlight .p-tabview-nav-link {
        color: var(--text-primary);
        background: var(--surface-1);
    }
    .p-tabview-panels {
        overflow-y: auto;
    }
    .p-tabview-panel {
        position: relative;
        padding: var(--space-xxl);
        flex-grow: 1;
        display: flex;
        flex-direction: column;
        height: 100%;
    }
}
</style>
