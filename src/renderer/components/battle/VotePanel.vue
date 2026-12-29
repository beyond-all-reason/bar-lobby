<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div :class="['group', 'vote-panel', { 'needs-vote': needsMyVote }]">
        <div ref="remainingTimeEl" :class="['remaining-time', { visible: !!vote?.until }]"></div>

        <div v-show="vote != undefined" class="active-vote">
            <div class="group-header flex-row flex-center-items gap-md">
                <div class="title">{{ t("lobby.components.battle.votePanel.vote") }}</div>
                <div class="action">{{ voteString }}</div>
                <div v-if="vote?.initiator" class="caller">
                    {{ t("lobby.components.battle.votePanel.calledBy", { initiator: initiatorName }) }}
                </div>
            </div>

            <div :class="['actions', { 'has-voted': hasVoted }]">
                <Button :class="['vote-button', 'ballot', 'green', { selected: myVote === 'yes' }]" :disabled="!canVote" @click="onYes">
                    {{ t("lobby.components.battle.votePanel.yes") }}
                </Button>
                <Button
                    :class="['vote-button', 'ballot', 'gray', { selected: myVote === 'abstain' }]"
                    :disabled="!canVote"
                    @click="onAbstain"
                >
                    {{ t("lobby.components.battle.votePanel.abstain") }}
                </Button>
                <Button class="vote-button gray" :disabled="!canCancel" @click="onCancel">
                    {{ t("lobby.components.battle.votePanel.cancel") }}
                </Button>
                <Button :class="['vote-button', 'ballot', 'red', { selected: myVote === 'no' }]" :disabled="!canVote" @click="onNo">
                    {{ t("lobby.components.battle.votePanel.no") }}
                </Button>
            </div>

            <template v-if="tally">
                <!-- Yes fills from the left, no from the right, pending voters are the gap; whichever side crosses the finish line (majority) has won -->
                <div class="majority-bar">
                    <template v-if="tally.bar">
                        <div class="fill yes" :style="{ width: `${tally.bar.yes * 100}%` }"></div>
                        <div class="fill no" :style="{ width: `${tally.bar.no * 100}%` }"></div>
                    </template>
                    <div
                        class="finish-line"
                        :style="{ left: `${tally.majority * 100}%` }"
                        :title="`${Math.round(tally.majority * 1000) / 10}%`"
                    ></div>
                </div>
                <div :class="['quorum-text', { met: tally.quorumMet }]">
                    {{ t("lobby.components.battle.votePanel.quorum", { cast: tally.cast, quorum: tally.quorum }) }}
                </div>
            </template>
        </div>
        <div
            :class="['history-title', { separated: vote }]"
            @click="toggleCollapse"
            @mouseenter="setHistoryHovered(true)"
            @mouseleave="collapseHistoryIfNotHovered"
        >
            <div>{{ t("lobby.components.battle.votePanel.history") }}</div>
            <div class="collapse-history">
                <div>
                    <Icon v-if="collapsed" :icon="chevronDown" :height="24" />
                    <Icon v-else :icon="chevronUp" :height="24" />
                </div>
            </div>
        </div>
        <!-- Absolutely positioned so an expanded history overlaps the chat below rather than pushing it down -->
        <div v-show="!collapsed" class="history-overlay" @mouseenter="setHistoryHovered(true)" @mouseleave="collapseHistoryIfNotHovered">
            <div v-if="historyEntries.length === 0">{{ t("lobby.components.battle.votePanel.noHistory") }}</div>
            <div v-for="entry in historyEntries" :key="entry.voteId">
                <div class="flex-row">
                    <Icon
                        :icon="getHistoryIcon(entry.outcome)"
                        :height="24"
                        :class="['margin-right-sm', `history-icon-${entry.outcome}`]"
                    />
                    <div>{{ getVoteString(entry.vote) }}</div>
                </div>
            </div>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed, ref, watch, onMounted, onUnmounted } from "vue";
import { useTypedI18n } from "@renderer/i18n";
import Button from "@renderer/components/controls/Button.vue";
import { lobby, lobbyStore } from "@renderer/store/lobby.store";
import { me } from "@renderer/store/me.store";
import { VoteOutcomes } from "tachyon-protocol/types";
import chevronDown from "@iconify-icons/mdi/chevron-down";
import chevronUp from "@iconify-icons/mdi/chevron-up";
import { Icon } from "@iconify/vue";
import successCircleOutline from "@iconify-icons/mdi/success-circle-outline";
import closeCircleOutline from "@iconify-icons/mdi/close-circle-outline";
import circleOffOutline from "@iconify-icons/mdi/circle-off-outline";
import alarm from "@iconify-icons/mdi/alarm";
import { getVoteActionUserId, useVoteString } from "@renderer/composables/useVoteString";
import { tallyVote } from "@renderer/utils/vote-tally";
import { useActiveLobbyStatus } from "@renderer/composables/useActiveLobbyStatus";

const { t } = useTypedI18n();
const { needsMyVote, isBoss, vote, voteTimeLeftMs } = useActiveLobbyStatus();

const collapsed = ref(true);
const historyHovered = ref(false);
const historyHoverCloseDelayMs = 100;
let collapseHistoryTimeout: number | undefined;

function toggleCollapse() {
    collapsed.value = !collapsed.value;
}

function setHistoryHovered(hovered: boolean) {
    historyHovered.value = hovered;
    if (hovered && collapseHistoryTimeout !== undefined) {
        window.clearTimeout(collapseHistoryTimeout);
        collapseHistoryTimeout = undefined;
    }
}

function collapseHistoryIfNotHovered() {
    setHistoryHovered(false);
    collapseHistoryTimeout = window.setTimeout(() => {
        collapseHistoryTimeout = undefined;
        if (!historyHovered.value) {
            collapsed.value = true;
        }
    }, historyHoverCloseDelayMs);
}

const historyEntries = computed(() =>
    Object.entries(lobbyStore.activeLobby?.voteHistory ?? {})
        .map(([voteId, v]) => ({ voteId, ...v }))
        .sort((a, b) => b.finishedAt - a.finishedAt)
);

function getHistoryIcon(outcome: VoteOutcomes) {
    switch (outcome) {
        case "passed":
            return successCircleOutline;
        case "failed":
            return closeCircleOutline;
        case "cancelled":
            return circleOffOutline;
        case "timeout":
            return alarm;
    }
}

const tally = computed(() => (vote.value ? tallyVote(vote.value) : null));

// Uses the Web Animations API rather than a CSS transition so it doesn't depend on paint timing or on the element being attached.
const remainingTimeEl = ref<HTMLElement>();
let remainingTimeAnimation: Animation | undefined;

function startRemainingTimeAnimation() {
    remainingTimeAnimation?.cancel();
    remainingTimeAnimation = undefined;
    const remainingMs = voteTimeLeftMs.value;
    if (!remainingTimeEl.value || remainingMs === null) return;
    remainingTimeAnimation = remainingTimeEl.value.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], {
        duration: remainingMs,
        easing: "linear",
        fill: "forwards",
    });
}

onMounted(startRemainingTimeAnimation);
watch([() => vote.value?.id, () => vote.value?.until], startRemainingTimeAnimation, { flush: "post" });
onUnmounted(() => remainingTimeAnimation?.cancel());

// Only users listed as voters can vote; the server includes the initiator and leaves out spectators.
const myVote = computed(() => vote.value?.voters[me.userId]?.vote);
const canVote = computed(() => myVote.value !== undefined);
const hasVoted = computed(() => myVote.value !== undefined && myVote.value !== "pending");
const canCancel = computed(() => vote.value !== null && (vote.value.initiator === me.userId || isBoss.value));

function submitVote(ballot: "yes" | "no" | "abstain") {
    // Disabled buttons can still be activated from the keyboard, so check eligibility here too.
    if (vote.value && canVote.value) {
        lobby.requestVoteSubmit({ id: vote.value.id, vote: ballot });
    }
}

function onYes() {
    submitVote("yes");
}

function onNo() {
    submitVote("no");
}

function onAbstain() {
    submitVote("abstain");
}

function onCancel() {
    if (canCancel.value) {
        lobby.requestVoteCancel();
    }
}

const { getUserName, getVoteString } = useVoteString(() => [
    vote.value?.initiator,
    getVoteActionUserId(vote.value?.action),
    ...historyEntries.value.map((entry) => getVoteActionUserId(entry.vote)),
]);

const initiatorName = computed(() => (vote.value ? getUserName(vote.value.initiator) : ""));

const voteString = computed(() => getVoteString(vote.value?.action));
</script>

<style lang="scss" scoped>
// Box matches LobbyTeamComponent/SpectatorsComponent so the vote panel reads as part of the same set.
.group {
    border: 1px inset var(--line-subtle);
    background: var(--scrim-3);
    padding: var(--space-md);
    position: relative;
    display: flex;
    flex-direction: column;
}
// Flashing gold edge while my vote is pending. An overlaid strip rather than a border so it doesn't shift the content;
// it fills with currentColor so the shared vote-flash keyframes (which animate color) drive it.
.vote-panel.needs-vote::before {
    content: "";
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 3px;
    background: currentColor;
    pointer-events: none;
    animation: vote-flash 1s ease-in-out infinite;
}
.remaining-time {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 3px;
    background: var(--surface-6);
    visibility: hidden;
    &.visible {
        visibility: visible;
    }
}
.active-vote {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
}
.group-header {
    margin-bottom: var(--space-sm);
}
.title {
    font-size: var(--font-size-20);
    filter: drop-shadow(2px 2px 2px var(--shadow-4));
}
.action {
    font-size: var(--font-size-16);
}
.actions {
    display: flex;
    flex-direction: row;
    width: 100%;
    justify-content: center;
    gap: var(--space-md);
}
.vote-button {
    font-size: var(--font-size-20);
    font-weight: var(--font-weight-semibold);
    flex-grow: 1;
    &.selected {
        outline: 2px solid var(--text-primary);
        outline-offset: -2px;
        box-shadow: 0 0 8px var(--highlight-3);
    }
}
// Once I've voted, fade the other ballots so my vote stands out; they stay clickable to change it. Cancel isn't a ballot,
// so it keeps full opacity for the initiator and bosses.
.actions.has-voted .ballot:not(.selected) {
    opacity: 0.6;
    &:hover {
        opacity: 1;
    }
}
.caller {
    margin-left: auto;
    font-size: var(--font-size-14);
    opacity: 0.5;
}
.majority-bar {
    position: relative;
    width: 100%;
    height: 10px;
    margin-top: var(--space-sm);
    background: var(--surface-2);
    border-top: 1px solid var(--line-strong);
}
.fill {
    position: absolute;
    top: 0;
    height: 100%;
    transition: width 0.2s ease-out;
    &.yes {
        left: 0;
        background: color-mix(in srgb, var(--data-positive) 60%, transparent);
    }
    &.no {
        right: 0;
        background: color-mix(in srgb, var(--accent-danger) 60%, transparent);
    }
}
.finish-line {
    position: absolute;
    top: -4px;
    bottom: -4px;
    width: 2px;
    transform: translateX(-50%);
    background: var(--surface-inverse);
    box-shadow: 0 0 2px var(--shadow-4);
}
.quorum-text {
    text-align: center;
    font-size: var(--font-size-14);
    opacity: 0.6;
    &.met {
        opacity: 0.9;
    }
}
.history-overlay {
    position: absolute;
    top: 100%;
    left: 0;
    width: 100%;
    max-height: 200px;
    overflow-y: auto;
    background: var(--scrim-6);
    border: 1px inset var(--line-subtle);
    box-shadow: 0 4px 8px var(--shadow-3);
    z-index: 10;
    padding: var(--space-lg);
}
.history-icon-passed {
    color: var(--data-positive);
}
.history-icon-failed {
    color: var(--accent-danger-text);
}
.history-icon-cancelled,
.history-icon-timeout {
    color: var(--text-muted);
}
.history-title {
    font-weight: var(--font-weight-bold);
    display: flex;
    flex-direction: row;
    align-items: center;
    // Cancel out .group's padding so the hover gradient reaches the box edges; padding restores the text position.
    margin: calc(-1 * var(--space-md));
    padding: var(--space-md);
    &.separated {
        margin-top: var(--space-md);
        padding-top: var(--space-sm);
        border-top: 1px solid var(--line-subtle);
    }
    &:hover {
        cursor: pointer;
        background: linear-gradient(to right, transparent, var(--surface-3), transparent);
    }
}
.collapse-history {
    display: flex;
    flex-direction: row;
    margin-left: auto;
}
</style>
