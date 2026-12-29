<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The sub menu: a strip of tabs for the pages of the open section, standing on the bottom bar.
Structure only; every value is a token.
-->

<template>
    <nav class="sub-menu">
        <SubTab v-for="item in items" :key="item.id" :selected="item.id === current" @click="emit('select', item.id)">
            {{ item.label }}
        </SubTab>
    </nav>
</template>

<script lang="ts" setup>
import SubTab from "@renderer/components/chrome/SubTab.vue";

defineProps<{
    items: { id: string; label: string }[];
    current?: string;
}>();

const emit = defineEmits<{ select: [id: string] }>();
</script>

<style lang="scss" scoped>
.sub-menu {
    display: inline-flex;
    align-items: stretch;
    gap: var(--sub-menu-gap);
    height: var(--sub-menu-height);
    padding: 0 var(--sub-menu-pad-x);
    border-style: solid;
    border-width: var(--sub-menu-edge-width) var(--sub-menu-edge-width) 0;
    border-color: var(--sub-menu-edge);
    background: var(--sub-menu-fill);
}
</style>
