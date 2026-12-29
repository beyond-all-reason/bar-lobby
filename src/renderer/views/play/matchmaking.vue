<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<route lang="json5">
{ meta: { title: "Matchmaking", order: 3, devOnly: false, onlineOnly: true, transition: { name: "slide-left" } } }
</route>

<template>
    <div>
        <div class="ranked-container">
            <div class="view-title">
                <h1>{{ t("lobby.multiplayer.ranked.title") }}</h1>
                <p>{{ t("lobby.multiplayer.ranked.description") }}</p>
            </div>
            <div class="my-rank">
                <div></div>
            </div>
            <div class="mode-select">
                <div v-if="matchmakingStore.isLoadingQueues" class="loading-queues">
                    {{ t("lobby.multiplayer.ranked.loadingQueues") }}
                </div>
                <div v-else-if="matchmakingStore.queueError" class="queue-error">
                    {{ t("lobby.multiplayer.ranked.queueError") }}: {{ matchmakingStore.queueError }}
                </div>
                <Button
                    v-else
                    v-for="queue in availableQueueIds"
                    :key="queue"
                    class="mode-column classic"
                    :class="{
                        selected: matchmakingStore.selectedQueue === queue,
                    }"
                    @click="queueSelected(queue)"
                    :disabled="matchmakingStore.status !== MatchmakingStatus.Idle"
                    ><span>{{ getPlaylistName(queue) }}</span>
                    <div class="info bl" v-if="matchmakingStore.selectedQueue === queue" @click.stop="onInfoClick">
                        <Icon :icon="informationIcon"></Icon>
                    </div>
                    <div
                        class="info br"
                        v-if="getTeamSize(queue) < getPartySize()"
                        v-tooltip.bottom="{ value: t('lobby.multiplayer.ranked.buttons.partyTooLargeTooltip') }"
                    >
                        <Icon :icon="stopAlertOutlineIcon"></Icon>
                    </div>
                </Button>
            </div>
            <div class="button-container">
                <button v-if="partyTooLarge" class="quick-play-button invalid" disabled>
                    {{ t("lobby.multiplayer.ranked.buttons.partyTooLarge") }}
                </button>
                <DownloadContentButton
                    v-else-if="matchmakingStore.status === MatchmakingStatus.Idle"
                    :maps="selectedQueueContent.maps"
                    :engines="selectedQueueContent.engines"
                    :games="selectedQueueContent.games"
                    :disabled="!matchmakingStore.selectedQueue"
                    @downloads-complete="downloading = false"
                    @downloads-started="downloading = true"
                    @click="matchmaking.joinQueue"
                    :class="'large'"
                    >{{ t("lobby.multiplayer.ranked.buttons.searchGame") }}</DownloadContentButton
                >
                <button
                    v-else-if="matchmakingStore.status === MatchmakingStatus.JoinRequested"
                    class="quick-play-button searching"
                    disabled
                >
                    {{ t("lobby.multiplayer.ranked.buttons.joinRequested") }}
                </button>
                <button v-else-if="matchmakingStore.status === MatchmakingStatus.Searching" class="quick-play-button searching" disabled>
                    {{ t("lobby.multiplayer.ranked.buttons.searchingForOpponent") }}
                </button>
                <button
                    v-else-if="matchmakingStore.status === MatchmakingStatus.MatchFound"
                    class="quick-play-button"
                    @click="matchmaking.ready"
                >
                    {{ t("lobby.multiplayer.ranked.buttons.matchFound", { seconds: matchmakingStore.readySecondsRemaining }) }}
                </button>
                <button v-else-if="matchmakingStore.status === MatchmakingStatus.MatchAccepted" class="quick-play-button" disabled>
                    {{ t("lobby.multiplayer.ranked.buttons.accepted", { players: matchmakingStore.playersReady ?? 0 }) }}
                </button>
                <button
                    class="cancel-button"
                    :disabled="matchmakingStore.status === MatchmakingStatus.Idle"
                    :class="{
                        disabled: matchmakingStore.status === MatchmakingStatus.Idle,
                    }"
                    @click="matchmaking.cancel"
                >
                    {{ t("lobby.multiplayer.ranked.buttons.cancel") }}
                </button>
                <p class="txt-error" v-if="matchmakingStore.errorMessage">{{ matchmakingStore.errorMessage }}</p>
            </div>
        </div>
        <QueueDownloadsModal
            v-model="isQueueDownloadsModalOpen"
            :title="t('lobby.multiplayer.ranked.modalTitle')"
            :queue="matchmakingStore.selectedQueue"
            @close-modal="isQueueDownloadsModalOpen = false"
        />
    </div>
</template>

<script lang="ts" setup>
import { getPartySize, usePartySizeMatchmaking } from "@renderer/composables/usePartySizeMatchmaking";
import { MatchmakingStatus, matchmakingStore, getPlaylistName, queueContent } from "@renderer/store/matchmaking.store";
import { useMatchmakingActions } from "@renderer/composables/useMatchmakingActions";
import Button from "primevue/button";
import { useTypedI18n } from "@renderer/i18n";
import { computed, onActivated, ref } from "vue";
import DownloadContentButton from "@renderer/components/controls/DownloadContentButton.vue";
import QueueDownloadsModal from "@renderer/components/misc/QueueDownloadsModal.vue";
import informationIcon from "@iconify-icons/mdi/information";
import stopAlertOutlineIcon from "@iconify-icons/mdi/stop-alert-outline";
import { Icon } from "@iconify/vue";

const { t } = useTypedI18n();
const matchmaking = useMatchmakingActions();

const isQueueDownloadsModalOpen = ref(false);

const availableQueueIds = computed(() => {
    return [...matchmakingStore.playlists]
        .sort((a, b) => a.teamSize * a.numOfTeams - b.teamSize * b.numOfTeams)
        .map((playlist) => playlist.id);
});

const selectedQueueContent = computed(() => queueContent(matchmakingStore.playlists.find((p) => p.id === matchmakingStore.selectedQueue)));

const downloading = ref(false);

function queueSelected(queue: string) {
    // Switching the active queue during a download cannot be allowed because it messes with state.
    if (downloading.value) {
        return;
    } else matchmaking.selectQueue(queue);
}

onActivated(() => {
    matchmaking.listQueues();
});

function onInfoClick() {
    if (!downloading.value) isQueueDownloadsModalOpen.value = true;
}
const { partyTooLarge } = usePartySizeMatchmaking();

function getTeamSize(queue: string) {
    const playlist = matchmakingStore.playlists.find((p) => p.id === queue);
    return playlist ? playlist.teamSize : 0;
}
</script>

<style lang="scss" scoped>
.ranked-container {
    display: flex;
    flex-direction: column;
    align-self: center;
    gap: var(--space-xl);
    height: 100%;
    width: 100%;
    max-width: 1000px;
    overflow: visible;
}

.join-queue {
    margin: 0 auto;
    display: block;
    margin-top: var(--space-xl);
}

.mode-select {
    display: flex;
    height: 100%;
    overflow: visible;
    gap: var(--space-5xl);
}

.loading-queues,
.queue-error {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 200px;
    color: var(--text-secondary);
    font-size: var(--font-size-20);
    text-align: center;
}

.queue-error {
    color: var(--accent-danger-text);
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
    filter: brightness(0.7) saturate(0.1);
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
    z-index: 1;
    filter: brightness(1);
    box-shadow: 0 0 10px 5px var(--shadow-3);
}

.mode-column.selected {
    flex: 1.5;
    z-index: 1;
    filter: brightness(1);
    transform: scale(1.05);
    box-shadow: 0 0 10px 5px var(--shadow-3);
}

.button-container {
    display: flex;
    flex-direction: column;
    justify-content: center;
    margin-top: var(--space-4xl);
    margin-bottom: var(--space-4xl);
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

.quick-play-button.invalid {
    background: linear-gradient(0deg, var(--bg-2), var(--bg-3));
}

.searching {
    animation: pulse 3s infinite ease-in-out;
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

.cancel-button {
    align-self: center;
    width: 200px;
    text-transform: uppercase;
    font-family: var(--font-display);
    font-weight: var(--font-weight-bold);
    font-size: var(--font-size-24);
    padding: var(--space-xl) var(--space-4xl);
    color: var(--text-primary);
    // background: linear-gradient(90deg, #c52222, #a31616);
    border: none;
    border-radius: var(--radius-sm);
    // box-shadow: 0 0 15px rgba(197, 34, 34, 0.4);
    text-align: center;
    cursor: pointer;
    position: relative;
    overflow: hidden;
    transition: all 0.3s ease;
}

.cancel-button:hover {
    // box-shadow: 0 0 25px rgba(197, 34, 34, 0.6);
    color: var(--text-secondary);
    // transform: scale(0.99);
    text-shadow: 0 0 25px var(--highlight-3);
}

.cancel-button::before {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 200%;
    height: 200%;
    background: var(--surface-2);
    transform: translate(-50%, -50%) scale(0);
    border-radius: var(--radius-round);
    transition: transform 0.4s ease;
}

.disabled {
    cursor: not-allowed;
    opacity: 0.1;
}

.info {
    position: absolute;
    font-size: var(--font-size-24);
    font-weight: var(--font-weight-semibold);
    padding: var(--space-xs) var(--space-sm);
    transition: 0.2s opacity;
    opacity: 0.6;
    &.bl {
        bottom: 10px;
        left: 10px;
    }
    &.br {
        bottom: 10px;
        right: 10px;
        flex-wrap: wrap-reverse;
        justify-content: flex-end;
        max-width: 55%;
    }
}
.info:hover {
    font-size: var(--font-size-32);
    opacity: 1;
}
</style>
