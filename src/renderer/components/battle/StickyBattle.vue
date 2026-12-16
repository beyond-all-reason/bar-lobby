<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <!-- <div class="sticky-battle flex-row" v-if="battleStore" @click="openBattle">
        <div class="leave" @click.stop="leaveLobby">
            <Icon :icon="closeThick" height="18" />
        </div>
        <div class="title flex-col flex-center">
            <Icon :color="color" :icon="swordCross" height="32"></Icon>
        </div>
        <div class="flex-col flex-center-content">
            <div class="label">{{ battleStore?.title }}</div>
            <div class="flex-row gap-md">
                <div class="flex-row flex-center gap-xs">
                    <Icon :icon="accountIcon" height="18" />
                    <div>{{ playerCount }}</div>
                </div>
                <div class="flex-row flex-center gap-sm">
                    <Icon :icon="robotIcon" height="18" />
                    <div>{{ botCount }}</div>
                </div>
                <div class="flex-row flex-center gap-xs">
                    <Icon :icon="eyeIcon" height="18" />
                    <div>{{ specCount }}</div>
                </div>
            </div>
        </div>
    </div> -->
    <!-- <BattleLobbyModal v-model="isLobbyOpen" /> -->
    <BattleLobbyDrawer />
</template>

<script lang="ts" setup>
// import { Icon } from "@iconify/vue";
// import accountIcon from "@iconify-icons/mdi/account";
// import closeThick from "@iconify-icons/mdi/close-thick";
// import eyeIcon from "@iconify-icons/mdi/eye";
// import robotIcon from "@iconify-icons/mdi/robot";
// import swordCross from "@iconify-icons/mdi/sword-cross";
// import { computed } from "vue";
// import { battleActions, battleStore, battleWithMetadataStore } from "@renderer/store/battle.store";
import BattleLobbyDrawer from "@renderer/components/battle/BattleLobbyDrawer.vue";

// const playerCount = computed(() => battleWithMetadataStore.participants.length);
// const botCount = computed(() => battleWithMetadataStore.bots.length);
// const specCount = computed(() => battleWithMetadataStore.spectators.length);

// const color = computed(() => {
//     //TODO need a better way to check content status
//     // if (mePlayer.battleStatus.sync.engine < 1 || mePlayer.battleStatus.sync.game < 1 || mePlayer.battleStatus.sync.map < 1) {
//     //     return "rgb(165, 30, 30)";
//     // } else if (!mePlayer.battleStatus.isReady) {
//     //     return "rgb(243, 213, 79)";
//     // } else {
//     //     return "rgb(120, 189, 57)";
//     // }
//     return "rgb(120, 189, 57)";
// });

// async function openBattle() {
//     battleStore.isLobbyOpened = true;
// }

// function leaveLobby() {
//     battleStore.isLobbyOpened = true;
//     battleActions.leaveLobby();
// }
</script>

<style lang="scss" scoped>
@use "@renderer/styles/_mixins.scss" as *;
.sticky-battle {
    position: absolute;
    bottom: 20px;
    left: -30px;
    z-index: 4;
    padding: var(--space-md) var(--space-xxl) var(--space-sm) var(--space-5xl);
    gap: var(--space-md);
    transition: all 0.1s ease-in-out;
    will-change: left;
    &.hidden {
        left: -400px !important;
    }
    &:before {
        @include fullsize;
        left: 0;
        top: 0;
        z-index: -1;
        background: linear-gradient(90deg, var(--scrim-3) 60%, transparent 100%);
        backdrop-filter: blur(8px) brightness(150%);
        transform: skewX(30deg);
        border-top: 1px solid var(--line-strong);
        border-right: 1px solid var(--line-emphasis);
        border-bottom: 1px solid var(--line-subtle);
        box-shadow: 3px 2px 10px var(--shadow-2);
    }
    &:hover {
        left: 0;
        &:before {
            backdrop-filter: blur(8px) brightness(300%);
        }
    }
}

.title {
    font-size: var(--font-size-30);
    display: flex;
    align-items: center;
    justify-content: center;
}

.label {
    font-size: var(--font-size-12);
    font-weight: var(--font-weight-medium);
    text-transform: uppercase;
    opacity: 0.7;
}

.leave {
    position: absolute;
    top: 0;
    left: 0;
    height: 100%;
    background: linear-gradient(
        color-mix(in srgb, var(--accent-danger) 90%, transparent),
        color-mix(in srgb, color-mix(in srgb, var(--accent-danger) 75%, var(--bg)) 90%, transparent)
    );
    border-top: 1px solid var(--line-emphasis);
    border-bottom: 1px solid transparent;
    border-right: 1px solid var(--line-strong);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 var(--space-sm);
    &:hover {
        filter: brightness(1.2);
    }
}
</style>
