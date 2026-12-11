<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="lobby-drawer" :class="{ 'is-open': battleStore.isLobbyOpened }">
        <Panel class="panel" no-padding>
            <OfflineBattleComponent />
        </Panel>
    </div>
    <div class="backdrop" @click="battleLogic.setLobbyOpened(false)" v-if="battleStore.isLobbyOpened"></div>
</template>

<script lang="ts" setup>
import OfflineBattleComponent from "@renderer/components/battle/OfflineBattleComponent.vue";
import Panel from "@renderer/components/common/Panel.vue";
import { battleLogic } from "@renderer/logic/battle";
import { battleStore } from "@renderer/store/battle.store";
import { onKeyDown } from "@vueuse/core";
import { isAnyModalOpen } from "@renderer/composables/useModalStack";
import { watch } from "vue";
import { useRoute } from "vue-router";

// watch for route changes and close the lobby drawer when navigating to another view for example library
const route = useRoute();
watch(
    () => route.path,
    () => battleLogic.setLobbyOpened(false)
);

onKeyDown(
    "Escape",
    (e) => {
        // A modal opened from the lobby, like the map selector, takes the keypress instead.
        if (battleStore.isLobbyOpened && !isAnyModalOpen.value) {
            e.preventDefault();
            e.stopPropagation();
            battleLogic.setLobbyOpened(false);
        }
    },
    { target: document }
);
</script>

<style lang="scss" scoped>
// The drawer runs from the top of the window down to the bottom bar's tabs. Its panel fills it, so the logo stands on
// the panel, and what the panel holds starts beneath the logo.
.lobby-drawer {
    position: absolute;
    top: 0;
    bottom: var(--bottom-bar-reserve);
    left: 0;
    width: 900px;
    // Never wider than the window, which a large interface scale can make narrower than the drawer.
    max-width: 100%;
    transform: translateX(-100%);
    transition: all 0.4s ease-out;
    z-index: 2;
    &.is-open {
        transform: translateX(0);
    }
    box-shadow: 0 0 8px 1px var(--shadow-4);
}

.backdrop {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    // background-color: rgba(22, 22, 22, 0.6);
    backdrop-filter: blur(5px) saturate(20%);
    z-index: 1;
    transition: all 0.4s ease-in-out;
}

.panel {
    height: 100%;
    padding: var(--space-xl);
    padding-top: calc(var(--top-corners-reserve) + var(--space-md));
    background: linear-gradient(var(--bg-3), var(--bg-2), var(--bg));
    border: none;
    border-right: 2px solid var(--line-subtle);
    box-shadow: none;
}
</style>
