<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Panel class="popout-panel" :class="{ hidden: !open }" no-padding>
        <slot></slot>
    </Panel>
</template>

<script lang="ts" setup>
import Panel from "@renderer/components/common/Panel.vue";

defineProps<{
    open: boolean;
}>();
</script>

<style lang="scss" scoped>
.popout-panel {
    // The nav these sit in lets clicks through to the view.
    pointer-events: auto;
    position: fixed;
    right: 0;
    top: 70px;
    z-index: 2;
    min-width: 475px;
    max-width: 475px;
    min-height: 400px;
    max-height: 400px;
    background: var(--scrim-6);
    font-family: var(--font-body);
    :deep(.content) {
        padding: 0;
    }
    :deep(.p-tabview-panel) {
        padding: var(--space-lg);
    }
}
</style>
