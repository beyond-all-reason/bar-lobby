<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<route lang="json5">
{ meta: { title: "Overview", order: 0, transition: { name: "slide-left" } } }
</route>

<template>
    <div class="overview-container">
        <div class="columns">
            <div class="left-column">
                <Suspense>
                    <NewsFeed />
                    <template #fallback><Loader class="column-loader" :absolutePosition="false" /></template>
                </Suspense>
            </div>
            <div class="center-column">
                <img class="logo" :src="brandingLogic.logoFull()" />
                <div class="new-lobby-alpha">{{ t("lobby.overview.newLobbyAlpha") }}</div>
                <div class="new-lobby-subtext txt-multiline">{{ t("lobby.overview.newLobbySubtext") }}</div>
                <div class="button-container">
                    <button class="quick-play-button" @click="battleStore.isSelectingGameMode = true">
                        {{ t("lobby.buttons.quickPlay") }}
                    </button>
                </div>
            </div>
            <div class="right-column">
                <Suspense>
                    <DevlogFeed />
                    <template #fallback><Loader class="column-loader" :absolutePosition="false" /></template>
                </Suspense>
            </div>
        </div>
    </div>
</template>

<script lang="ts" setup>
import Loader from "@renderer/components/common/Loader.vue";
import DevlogFeed from "@renderer/components/misc/DevlogFeed.vue";
import NewsFeed from "@renderer/components/misc/NewsFeed.vue";
import { useTypedI18n } from "@renderer/i18n";
import { battleStore } from "@renderer/store/battle.store";
import { brandingLogic } from "@renderer/logic/branding";

const { t } = useTypedI18n();
</script>

<style lang="scss" scoped>
.overview-container {
    display: flex;
    flex-direction: column;
    align-self: center;
    width: 100%;
    height: 100%;
    padding: var(--space-xl) 60px;
}

.logo {
    margin-top: var(--space-3xl);
    filter: drop-shadow(3px 3px 5px var(--shadow-4));
    align-self: center;
    width: 500px;
}

.new-lobby-alpha {
    filter: drop-shadow(3px 3px 5px var(--shadow-4));
    font-size: var(--font-size-32);
    margin-top: var(--space-3xl);
    align-self: center;
    border-bottom: 1px solid var(--line-strong);
    padding-bottom: var(--space-md);
    margin-bottom: var(--space-md);
}

.new-lobby-subtext {
    color: var(--text-secondary);
    filter: drop-shadow(3px 3px 5px var(--shadow-4));
    max-width: 800px;
    text-align: center;
    font-size: var(--font-size-20);
    align-self: center;
}

.button-container {
    display: flex;
    justify-content: center;
    margin-top: var(--space-4xl);
    flex-grow: 1;
}

.quick-play-button {
    align-self: center;
    width: 500px;
    text-transform: uppercase;
    font-family: var(--font-display);
    font-weight: var(--font-weight-bold);
    font-size: var(--font-size-32);
    padding: var(--space-xl) var(--space-4xl);
    color: var(--text-primary);
    background: linear-gradient(90deg, var(--accent-confirm), var(--accent-confirm-strong));
    border: none;
    border-radius: var(--radius-sm);
    box-shadow: 0 0 15px color-mix(in srgb, var(--accent-confirm) 40%, transparent);
    text-align: center;
    cursor: pointer;
    position: relative;
    overflow: hidden;
    transition:
        transform 0.3s ease,
        box-shadow 0.3s ease;
}

.quick-play-button:hover {
    box-shadow: 0 0 25px color-mix(in srgb, var(--accent-confirm) 60%, transparent);
}

.quick-play-button::before {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 200%;
    height: 200%;
    background: var(--surface-4);
    transform: translate(-50%, -50%) scale(0);
    border-radius: var(--radius-round);
    transition: transform 0.4s ease;
}

.quick-play-button:hover::before {
    box-shadow: 0 0 15px color-mix(in srgb, var(--accent-confirm) 40%, transparent);
}

.columns {
    display: flex;
    gap: var(--space-lg);
    height: 100%;
}

.left-column,
.right-column {
    width: 460px;
    height: 100%;
}

.center-column {
    display: flex;
    flex-grow: 1;
    flex-direction: column;
}

.column-loader {
    position: relative;
    top: 25%;
}
</style>
