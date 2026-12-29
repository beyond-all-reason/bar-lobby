<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="breadcrumbs">
        <div class="item back" @click="onBack">
            <Icon :icon="chevronLeft" height="21" />
            <div>{{ t("lobby.navbar.breadcrumbs.back") }}</div>
        </div>
        <template v-for="item in currentRoute.matched" :key="item.path">
            <div v-if="item.children" class="separator">/</div>
            <router-link class="item" :class="{ active: item.path === currentRoute.path }" :to="item.path">
                {{ item.meta.title ?? item.name }}
            </router-link>
        </template>
    </div>
</template>

<script lang="ts" setup>
import { Icon } from "@iconify/vue";
import chevronLeft from "@iconify-icons/mdi/chevron-left";
import { useRouter } from "vue-router";
import { useTypedI18n } from "@renderer/i18n";
const { t } = useTypedI18n();

const router = useRouter();
const currentRoute = router.currentRoute;

function onBack() {
    router.back();
}
</script>

<style lang="scss" scoped>
.breadcrumbs {
    position: absolute;
    top: 0;
    left: 0;
    opacity: 1;
    display: flex;
    flex-direction: row;
    align-items: center;
    padding-right: var(--space-md);
    padding-bottom: var(--space-xs);
    transition: 0.4s opacity;
    &.hidden {
        opacity: 0;
    }
}
.item {
    padding: var(--space-sm) var(--space-md);
    color: var(--text-muted);
    display: flex;
    align-items: center;
    font-size: var(--font-size-16);
    &:hover,
    &.active {
        color: var(--text-primary);
    }
}
.back {
    padding: var(--space-sm) var(--space-sm);
}
.separator {
    color: var(--text-muted);
}
</style>
