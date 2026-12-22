<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The top of the screen: the logo in the top left corner and the cluster of utility buttons in the top right, floating
over the view with no bar behind them. The main menu and the section tabs are in the bottom bar.

Where a screen takes the top for itself (`settingsOnly`: the campaign past campaign select), all of that is put away
and Settings alone stands in the top right corner, so the player can reach it from every screen. The party indicator
stands beside it for as long as it has something to show: an invite can arrive on any screen, and nothing else leads
to the party.
-->

<template>
    <div class="nav" :class="{ hidden: hidden || settingsOnly }">
        <button class="logo" type="button" @click="onLogoClick">
            <img :src="brandingLogic.logoFull()" :class="{ dim: tachyonStore.springConnectionDetails }" />
            <ActiveBattleVideo class="battle-video" v-if="tachyonStore.springConnectionDetails" />
        </button>
        <div class="drag-window-area"></div>
        <div class="cluster">
            <PartyIndicator />
            <ServerStatus v-if="settingsStore.devMode" />
            <Button
                v-if="connectionStore.isAuthenticated && settingsStore.devMode"
                v-tooltip.bottom="t('lobby.navbar.tooltips.directMessages')"
                v-click-away:messages="() => (messagesOpen = false)"
                :class="['icon', { active: messagesOpen }]"
                @click="messagesOpen = !messagesOpen"
            >
                <Icon :icon="messageIcon" />
                <div v-if="messagesUnread" class="unread-dot"></div>
            </Button>
            <Button
                v-if="settingsStore.devMode"
                v-tooltip.bottom="t('lobby.navbar.tooltips.friends')"
                v-click-away:friends="() => (friendsOpen = false)"
                :class="['icon', { active: friendsOpen }]"
                @click="handleFriendsClick"
            >
                <Icon :icon="accountMultiple" />
            </Button>
            <DownloadsButton
                v-tooltip.bottom="t('lobby.navbar.tooltips.downloads')"
                v-click-away:downloads="() => (downloadsOpen = false)"
                :class="['icon', { active: downloadsOpen }]"
                @click="downloadsOpen = !downloadsOpen"
            />
            <Button v-tooltip.bottom="t('lobby.navbar.tooltips.settings')" class="icon" @click="settingsOpen = true">
                <Icon :icon="cog" />
            </Button>
            <Button v-tooltip.bottom="t('lobby.navbar.tooltips.minimize')" class="icon" @click="minimizeWindow">
                <Icon :icon="windowMinimize" />
            </Button>
            <Button
                v-tooltip.bottom="settingsStore.fullscreen ? t('lobby.navbar.tooltips.windowed') : t('lobby.navbar.tooltips.fullscreen')"
                class="icon"
                @click="toggleFullscreen"
            >
                <Icon :icon="settingsStore.fullscreen ? fullscreenExit : fullscreen" />
            </Button>
            <button
                class="portrait"
                type="button"
                :title="connectionStore.isAuthenticated ? me.username : undefined"
                @click="onPortraitClick"
            >
                <Icon :icon="account" />
            </button>
        </div>

        <TransitionGroup name="slide-right">
            <Messages v-show="messagesOpen" key="messages" v-model="messagesOpen" v-click-away:messages="() => (messagesOpen = false)" />
            <Friends v-show="friendsOpen" key="friends" v-model="friendsOpen" v-click-away:friends="() => (friendsOpen = false)" />
            <Downloads
                v-show="downloadsOpen"
                key="downloads"
                v-model="downloadsOpen"
                v-click-away:downloads="() => (downloadsOpen = false)"
            />
        </TransitionGroup>

        <Exit v-model="exitOpen" />
    </div>
    <!-- A button of its own, not the cluster's: the cluster goes as one, and this comes in where nothing moves. -->
    <div class="cluster alone" :class="{ hidden: hidden || !settingsOnly }">
        <PartyIndicator />
        <Button v-tooltip.bottom="t('lobby.navbar.tooltips.settings')" class="icon" @click="settingsOpen = true">
            <Icon :icon="cog" />
        </Button>
    </div>
</template>

<script lang="ts" setup>
import { Icon } from "@iconify/vue";
import account from "@iconify-icons/mdi/account";
import accountMultiple from "@iconify-icons/mdi/account-multiple";
import messageIcon from "@iconify-icons/mdi/chat";
import windowMinimize from "@iconify-icons/mdi/window-minimize";
import fullscreen from "@iconify-icons/mdi/fullscreen";
import fullscreenExit from "@iconify-icons/mdi/fullscreen-exit";

import cog from "@iconify-icons/mdi/cog";
import { computed, inject, Ref, ref, watch } from "vue";
import { useTypedI18n } from "@renderer/i18n";
const { t } = useTypedI18n();

import Button from "@renderer/components/controls/Button.vue";
import Downloads from "@renderer/components/navbar/Downloads.vue";
import DownloadsButton from "@renderer/components/navbar/DownloadsButton.vue";
import Exit from "@renderer/components/navbar/Exit.vue";
import Friends from "@renderer/components/navbar/Friends.vue";
import Messages from "@renderer/components/navbar/Messages.vue";
import PartyIndicator from "@renderer/components/navbar/PartyIndicator.vue";
import { useRouter } from "vue-router";
import { mainWindowApi } from "@renderer/api/main-window";
import { settingsLogic } from "@renderer/logic/settings";
import { settingsStore } from "@renderer/store/settings.store";
import { me } from "@renderer/store/me.store";
import ServerStatus from "@renderer/components/navbar/ServerStatus.vue";
import { useLogInConfirmation } from "@renderer/composables/useLogInConfirmation";
import { chatStore } from "@renderer/store/chat.store";
import { tachyonStore } from "@renderer/store/tachyon.store";
import { connectionStore } from "@renderer/store/connection.store";
import ActiveBattleVideo from "@renderer/components/misc/ActiveBattleVideo.vue";
import { brandingLogic } from "@renderer/logic/branding";

defineProps<{
    hidden?: boolean;
    settingsOnly?: boolean;
}>();

const router = useRouter();
const messagesOpen = ref(false);
const friendsOpen = ref(false);
const downloadsOpen = ref(false);
const settingsOpen = inject<Ref<boolean>>("settingsOpen")!;
const exitOpen = inject<Ref<boolean>>("exitOpen")!;

const { openLogInConfirmation } = useLogInConfirmation();
function handleFriendsClick() {
    if (!connectionStore.isAuthenticated || !connectionStore.isConnected) {
        openLogInConfirmation(router.currentRoute.value);
        return;
    }
    friendsOpen.value = !friendsOpen.value;
}

watch(
    () => connectionStore.isConnected,
    (isConnected) => {
        if (!isConnected) friendsOpen.value = false;
    }
);

const messagesUnread = computed(() => [...chatStore.userChats.values()].some((m) => m.at(-1)?.seen === false));

function minimizeWindow() {
    mainWindowApi.minimize();
}

function toggleFullscreen() {
    settingsLogic.update({ fullscreen: !settingsStore.fullscreen });
}

// Signed in: the player's profile. Otherwise: offer to log in.
function onPortraitClick() {
    if (connectionStore.isAuthenticated) {
        router.push(`/profile/${me.userId}`);
    } else {
        openLogInConfirmation(router.currentRoute.value);
    }
}

function onLogoClick() {
    if (tachyonStore.springConnectionDetails) {
        tachyonStore.rejoinModalOpen = true;
    } else {
        router.push("/play/menu");
    }
}
</script>

<style lang="scss" scoped>
.nav {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    z-index: 2;
    display: flex;
    align-items: flex-start;
    padding: var(--top-corners-inset-y) var(--top-corners-inset-x) 0;
    pointer-events: none;
    transition:
        transform var(--bars-fade),
        opacity var(--bars-fade);
    &.hidden {
        opacity: 0;
        transform: translateY(-100%);
    }
}
.logo,
.cluster {
    pointer-events: auto;
}
.logo {
    position: relative;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    img {
        display: block;
        height: var(--top-logo-height);
    }
}
.drag-window-area {
    flex-grow: 1;
    align-self: stretch;
    -webkit-app-region: drag !important;
}
.cluster {
    display: flex;
    align-items: center;
    gap: var(--top-corners-gap);
    .button {
        position: relative;
        background: none;
        border: none;
        box-shadow: none;
        color: var(--top-cluster-icon);
        font-size: var(--top-cluster-icon-size);
        &:hover,
        &.active {
            color: var(--top-cluster-icon-hover);
            background: var(--top-corners-button-hover);
        }
    }
}
// In the corner the cluster stands in, in a box of a known size: what is drawn near that corner keeps clear of it.
.alone {
    position: absolute;
    top: var(--top-corners-inset-y);
    right: var(--top-corners-inset-x);
    z-index: 2;
    transition: opacity var(--bars-fade);
    .button {
        width: var(--top-settings-size);
        height: var(--top-settings-size);
        :deep(.p-button) {
            padding: 0;
        }
    }
    // Out of reach once it has gone.
    &.hidden {
        opacity: 0;
        visibility: hidden;
        transition:
            opacity var(--bars-fade),
            visibility 0s var(--bars-fade);
    }
}
.portrait {
    display: grid;
    place-items: center;
    width: var(--top-portrait-size);
    height: var(--top-portrait-size);
    padding: 0;
    border: var(--top-portrait-edge-width) solid var(--top-portrait-edge);
    border-radius: var(--top-portrait-radius);
    background: var(--top-portrait-fill);
    color: var(--top-cluster-icon);
    font-size: var(--top-cluster-icon-size);
    cursor: pointer;
    &:hover {
        color: var(--top-cluster-icon-hover);
    }
}
.unread-dot {
    position: absolute;
    top: var(--top-badge-inset);
    right: var(--top-badge-inset);
    width: var(--top-badge-size);
    height: var(--top-badge-size);
    border-radius: var(--radius-round);
    background: var(--top-badge);
}
.battle-video {
    position: absolute;
    top: 50%;
    left: 0;
    width: 100%;
    transform: translateY(-50%);
    z-index: 2;
}
.dim {
    filter: brightness(0.12);
}
</style>
