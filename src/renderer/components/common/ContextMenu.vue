<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <ContextMenu ref="contextMenu" :model="model" v-bind="$attrs" @hide="onHide" />
</template>

<script lang="ts">
// Shared by every instance so only one menu is open at a time. PrimeVue's show() stops the contextmenu
// event propagating, so an open menu never hears the right click that opens another and would stay open.
let closeOpenMenu: (() => void) | undefined;
</script>

<script lang="ts" setup>
// https://primefaces.org/primevue/contextmenu

import ContextMenu, { ContextMenuProps } from "primevue/contextmenu";
import { onBeforeUnmount, ref } from "vue";

// Only model is declared, so it must be forwarded explicitly. Every other PrimeVue prop and event stays in
// $attrs; declaring them would drop them from $attrs, and Vue's boolean casting would override PrimeVue's defaults.
const { model } = defineProps<{ model?: ContextMenuProps["model"] }>();

const contextMenu = ref<ContextMenu>();

defineExpose<{
    hide: ContextMenu["hide"];
    show: ContextMenu["show"];
    toggle: ContextMenu["toggle"];
}>({
    hide,
    show,
    toggle,
});

function hide(): void {
    contextMenu.value!.hide();
}

function show(event: Event): void {
    if (closeOpenMenu !== hide) closeOpenMenu?.();
    closeOpenMenu = hide;
    contextMenu.value!.show(event);
}

function toggle(event: Event): void {
    if (closeOpenMenu === hide) hide();
    else show(event);
}

function onHide(): void {
    if (closeOpenMenu === hide) closeOpenMenu = undefined;
}

onBeforeUnmount(onHide);
</script>

<style lang="scss">
.p-contextmenu,
.p-submenu-list {
    border: 1px solid var(--line-strong);
    box-shadow: 3px 3px 10px var(--shadow-3);
    font-weight: var(--font-weight-medium);
}
.p-submenu-list {
    margin-top: calc(-1 * var(--space-xxs)) !important;
}
.p-menuitem-link {
    background: var(--bg);
    padding: var(--space-md) !important;
    &:hover {
        background: var(--surface-inverse);
        color: var(--text-inverse);
        text-shadow: none;
    }
}
.p-menuitem-link {
    display: flex;
    gap: var(--space-sm);
    font-size: var(--font-size-16);
}
</style>
