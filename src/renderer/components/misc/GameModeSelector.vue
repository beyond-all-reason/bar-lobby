<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="mode-select">
        <div class="mode-column classic" @click="selectGameMode(GameModeID.CLASSIC)">
            <span>{{ t("lobby.components.misc.gameModeSelector.classic") }}</span>
            <button class="quick-play-button">{{ t("lobby.components.misc.gameModeSelector.classicDescription") }}</button>
        </div>
        <div class="mode-column raptors" @click="selectGameMode(GameModeID.RAPTORS)">
            <span>{{ t("lobby.components.misc.gameModeSelector.raptors") }}</span>
            <button class="quick-play-button">{{ t("lobby.components.misc.gameModeSelector.raptorsDescription") }}</button>
        </div>
        <div class="mode-column scavengers" @click="selectGameMode(GameModeID.SCAVENGERS)">
            <span>{{ t("lobby.components.misc.gameModeSelector.scavengers") }}</span>
            <button class="quick-play-button">{{ t("lobby.components.misc.gameModeSelector.scavengersDescription") }}</button>
        </div>
        <div class="mode-column ffa" @click="selectGameMode(GameModeID.FFA)">
            <span>{{ t("lobby.components.misc.gameModeSelector.ffa") }}</span>
            <button class="quick-play-button">{{ t("lobby.components.misc.gameModeSelector.ffaDescription") }}</button>
        </div>
    </div>
</template>
<script lang="ts" setup>
import { GameModeID } from "@main/game/battle/battle-types";
import { battleActions } from "@renderer/store/battle.store";
import { useTypedI18n } from "@renderer/i18n";

const { t } = useTypedI18n();
const emit = defineEmits<{
    selected: [];
}>();

async function selectGameMode(gameMode: GameModeID) {
    await battleActions.loadGameMode(gameMode);
    emit("selected");
}
</script>

<style lang="scss" scoped>
.mode-select {
    display: flex;
    height: 100%;
    overflow: visible;
}

.mode-column {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    background-size: cover;
    background-position: center;
    background-repeat: no-repeat;
    color: var(--text-primary);
    font-size: var(--font-size-32);
    text-align: center;
    transition: all 0.3s ease;
    filter: brightness(0.7);
    transform: skewX(-5deg);
    padding-top: var(--space-3xl);
    span {
        font-size: var(--font-size-32);
        text-transform: uppercase;
        font-weight: var(--font-weight-bold);
        filter: drop-shadow(3px 3px 5px var(--shadow-4));
    }
    &.classic {
        background-image: url("/src/renderer/assets/images/backgrounds/5.jpg");
    }
    &.raptors {
        background-image: url("/src/renderer/assets/images/modes/raptors.jpg");
    }
    &.scavengers {
        background-image: url("/src/renderer/assets/images/modes/scavengers.webp");
    }
    &.ffa {
        background-image: url("/src/renderer/assets/images/modes/ffa.jpg");
    }
}

.mode-column:last-child {
    border-right: none;
}

/* On hover/active */
.mode-column:hover {
    flex: 1.5;
    z-index: 1;
    filter: brightness(1);
    transform: scale(1.05) skewX(0deg);
    box-shadow: 0 0 10px 5px var(--shadow-3);
}

.quick-play-button {
    height: 120px;
    width: 100%;
    align-self: center;
    text-transform: uppercase;
    font-family: var(--font-display);
    font-weight: var(--font-weight-bold);
    font-size: var(--font-size-32);
    padding: var(--space-xl) calc(50% - 122px);
    color: var(--text-primary);
    background: linear-gradient(90deg, var(--accent-confirm), var(--accent-confirm-strong));
    border: none;
    border-radius: var(--radius-sm);
    box-shadow: 0 8px 15px color-mix(in srgb, var(--accent-confirm) 40%, transparent);
    text-align: center;
    cursor: pointer;
    position: relative;
    overflow: hidden;
    transition: all 0.3s ease;
}

.quick-play-button:hover {
    box-shadow: 0 12px 25px color-mix(in srgb, var(--accent-confirm) 60%, transparent);
}

.quick-play-button:hover::before {
    box-shadow: 0 8px 15px color-mix(in srgb, var(--accent-confirm) 40%, transparent);
}
</style>
