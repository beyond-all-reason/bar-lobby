<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<route lang="json5">
{ props: true, meta: { title: "Party", hide: true, transition: { name: "slide-left" } } }
</route>
<template>
    <div>
        <div class="party-container">
            <div class="view-title">
                <h1>{{ t("lobby.views.party.title") }}</h1>
            </div>
            <Panel no-padding class="party-panel">
                <TabView v-model:activeIndex="tabIndex" class="party-tabs">
                    <TabPanel :disabled="!showParty">
                        <template #header>
                            <div class="tab-header">
                                <span>{{ t("lobby.views.party.partyTab") }}</span>
                                <div class="unread-dot" v-if="hasUnseenMessage() || hasUnseenUpdates()"></div>
                            </div>
                        </template>
                        <div class="party-tab-content flex-col gap-md">
                            <div class="flex-row members-header margin-bottom-lg">
                                <div class="flex-row members-list">
                                    <div class="flex-row gap-md members-group">
                                        <h3>{{ t("lobby.views.party.members") }}</h3>
                                        <div v-for="member in getActivePartyMembers()" :key="member.userId">
                                            <PartyMember :userId="member.userId" />
                                        </div>
                                    </div>
                                    <div class="flex-row gap-md members-group" v-if="displayInvites()">
                                        <h3>{{ t("lobby.views.party.invites") }}</h3>
                                        <div v-for="invite in getActivePartyInvites()" :key="invite.userId">
                                            <PartyInvitee :userId="invite.userId" />
                                        </div>
                                    </div>
                                </div>
                                <Button @click="leaveParty" class="leave-party red margin-left-lg margin-right-lg">{{
                                    t("lobby.views.party.leaveParty")
                                }}</Button>
                            </div>
                            <div class="party-main flex-row gap-md">
                                <div class="mode-select">
                                    <h3>{{ t("lobby.views.party.matchmakingQueues") }}</h3>
                                    <div v-if="matchmakingStore.playlists.length > 0">
                                        <div class="queues">
                                            <Button
                                                v-for="queue in availableQueueIds"
                                                :key="queue"
                                                @click="queueSelected(queue)"
                                                class="mm-queue-button classic"
                                                :class="{
                                                    selected: matchmakingStore.selectedQueue === queue,
                                                }"
                                                :disabled="matchmakingStore.status !== MatchmakingStatus.Idle"
                                            >
                                                <span>{{ getPlaylistName(queue) }}</span>
                                                <div
                                                    class="info bl"
                                                    v-if="matchmakingStore.selectedQueue === queue"
                                                    @click.stop="onInfoClick"
                                                >
                                                    <Icon :icon="informationIcon"></Icon>
                                                </div>
                                                <div
                                                    class="info br"
                                                    v-if="getTeamSize(queue) < getPartySize()"
                                                    v-tooltip.bottom="{ value: t('lobby.views.party.partyTooLargeTooltip') }"
                                                >
                                                    <Icon :icon="stopAlertOutlineIcon"></Icon>
                                                </div>
                                            </Button>
                                        </div>
                                    </div>
                                    <div v-else>
                                        <p>{{ t("lobby.views.party.noQueues") }}</p>
                                        <Button @click="requestMatchmakingQueues" class="blue">{{
                                            t("lobby.views.party.requestQueues")
                                        }}</Button>
                                    </div>
                                    <div class="button-container">
                                        <button v-if="partyTooLarge" class="quick-play-button invalid" disabled>
                                            {{ t("lobby.views.party.partyTooLarge") }}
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
                                        <button
                                            v-else-if="matchmakingStore.status === MatchmakingStatus.Searching"
                                            class="quick-play-button searching"
                                            disabled
                                        >
                                            {{ t("lobby.multiplayer.ranked.buttons.searchingForOpponent") }}
                                        </button>
                                        <button
                                            v-else-if="matchmakingStore.status === MatchmakingStatus.MatchFound"
                                            class="quick-play-button"
                                            @click="matchmaking.ready"
                                        >
                                            {{
                                                t("lobby.multiplayer.ranked.buttons.matchFound", {
                                                    seconds: matchmakingStore.readySecondsRemaining,
                                                })
                                            }}
                                        </button>
                                        <button
                                            v-else-if="matchmakingStore.status === MatchmakingStatus.MatchAccepted"
                                            class="quick-play-button"
                                            disabled
                                        >
                                            {{
                                                t("lobby.multiplayer.ranked.buttons.accepted", {
                                                    players: matchmakingStore.playersReady ?? 0,
                                                })
                                            }}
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
                                <ChatPanel type="party" :id="partyStore.activeParty" />
                            </div>
                        </div>
                    </TabPanel>
                    <TabPanel :disabled="!showInvites">
                        <template #header>
                            <div class="tab-header">
                                <span>{{ t("lobby.views.party.inviteTab") }}</span>
                                <div class="unread-dot" v-if="hasUnseenInvites()"></div>
                            </div>
                        </template>
                        <div>
                            <div v-if="!showInvites">
                                <p>{{ t("lobby.views.party.noInvites") }}</p>
                            </div>
                            <div v-for="[partyId, party] of partyStore.parties" :key="partyId">
                                <div
                                    class="flex-col"
                                    v-if="party.invited.some((invitee) => invitee.userId === me.userId)"
                                    v-in-view.once="() => partyLogic.markSeen(partyId)"
                                >
                                    <div>
                                        {{ t("lobby.views.party.receivedInvite", { users: getPartyMemberNames(partyId).join(", ") }) }}
                                    </div>
                                    <div class="flex-row padding-md">
                                        <Button @click="acceptInvite(partyId)" class="margin-right-md margin-left-md green">{{
                                            t("lobby.views.party.acceptInvite")
                                        }}</Button>
                                        <Button @click="declineInvite(partyId)" class="margin-right-md margin-left-md red">{{
                                            t("lobby.views.party.declineInvite")
                                        }}</Button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </TabPanel>
                </TabView>
            </Panel>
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
import { useTypedI18n } from "@renderer/i18n";
import { partyStore, PlayersPartyState } from "@renderer/store/party.store";
import { partyLogic } from "@renderer/logic/party";
import { alertRequestFailure } from "@renderer/utils/alert-request-failure";
import { computed, ref, watch } from "vue";
import ChatPanel from "@renderer/components/common/ChatPanel.vue";
import Panel from "@renderer/components/common/Panel.vue";
import { PartyId } from "tachyon-protocol/types";
import Button from "@renderer/components/controls/Button.vue";
import { useRouter } from "vue-router";
const router = useRouter();
import PartyMember from "@renderer/components/party/PartyMember.vue";
import PartyInvitee from "@renderer/components/party/PartyInvitee.vue";
import { db } from "@renderer/store/db";
import { useDexieLiveQueryWithDeps } from "@renderer/composables/useDexieLiveQuery";
import { UserId } from "tachyon-protocol/types";
import TabPanel from "primevue/tabpanel";
import TabView from "@renderer/components/common/TabView.vue";
import { me } from "@renderer/store/me.store";
import { MatchmakingStatus, matchmakingStore, getPlaylistName, queueContent } from "@renderer/store/matchmaking.store";
import { useMatchmakingActions } from "@renderer/composables/useMatchmakingActions";
import DownloadContentButton from "@renderer/components/controls/DownloadContentButton.vue";
import QueueDownloadsModal from "@renderer/components/misc/QueueDownloadsModal.vue";
import informationIcon from "@iconify-icons/mdi/information";
import stopAlertOutlineIcon from "@iconify-icons/mdi/stop-alert-outline";
import { Icon } from "@iconify/vue";
import { chatStore } from "@renderer/store/chat.store";
import { getPartySize, usePartySizeMatchmaking } from "@renderer/composables/usePartySizeMatchmaking";

const { t } = useTypedI18n();
const matchmaking = useMatchmakingActions();

const showInvites = computed(() => {
    if (partyStore.state === PlayersPartyState.InvitedOnly || partyStore.state === PlayersPartyState.JoinedAndInvited) return true;
    return false;
});
const showParty = computed(() => {
    if (partyStore.activeParty && partyStore.parties.has(partyStore.activeParty)) return true;
    if (partyStore.state === PlayersPartyState.JoinedOnly || partyStore.state === PlayersPartyState.JoinedAndInvited) return true;
    return false;
});

const tabIndex = ref(0);

// Keyed on the party rather than showParty, so accepting an invite while already in a party still opens the new one.
watch(
    () => partyStore.activeParty,
    (activeParty) => {
        if (activeParty) {
            tabIndex.value = 0;
        } else {
            // With no party, stay on invites even once they've all gone, so it shows that there are none.
            tabIndex.value = 1;
        }
    },
    { immediate: true }
);

async function acceptInvite(partyId: PartyId) {
    try {
        await partyLogic.acceptInvite({ partyId });
    } catch (error) {
        alertRequestFailure(error, "party/acceptInvite");
    }
}
async function declineInvite(partyId: PartyId) {
    try {
        await partyLogic.declineInvite({ partyId });
    } catch (error) {
        alertRequestFailure(error, "party/declineInvite");
    }
}
async function leaveParty() {
    try {
        await partyLogic.leave();
    } catch (error) {
        alertRequestFailure(error, "party/leave");
    }

    if (partyStore.state === PlayersPartyState.None) {
        router.push("/play/menu");
    }
}
function getPartyMemberNames(partyId: PartyId) {
    const memberIds = partyStore.parties.get(partyId)?.members.map((member) => member.userId);
    const arr: string[] = [];
    if (!displayNames.value) return [];
    for (const userId of memberIds ?? []) {
        arr.push(displayNames.value.get(userId) ?? userId);
    }
    return arr;
}
const displayNames = useDexieLiveQueryWithDeps(partyStore.parties, async () => {
    const map = new Map<UserId, string>();
    await db.users.each(function (user) {
        map.set(user.userId, user.username);
    });
    return map;
});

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

function requestMatchmakingQueues() {
    matchmaking.listQueues();
}

function onInfoClick() {
    if (!downloading.value) isQueueDownloadsModalOpen.value = true;
}
function displayInvites() {
    if (!partyStore.activeParty || !partyStore.parties.get(partyStore.activeParty)) return false;
    return partyStore.parties.get(partyStore.activeParty)!.invited.length > 0;
}

function hasUnseenMessage() {
    if (!partyStore.activeParty) return false;
    return chatStore.partyChats.get(partyStore.activeParty)?.at(-1)?.seen === false;
}

function hasUnseenInvites() {
    for (const party of partyStore.parties.values()) {
        if (party.seen === false && party.invited.some((invitee) => invitee.userId === me.userId)) {
            return true;
        }
    }
    return false;
}
function hasUnseenUpdates() {
    if (tabIndex.value === 0) return false;
    if (!partyStore.activeParty || !partyStore.parties.get(partyStore.activeParty)) return false;
    return !partyStore.parties.get(partyStore.activeParty)!.seen;
}

// Party updates arrive unseen, so mark them seen as they come in while the party tab is open.
watch(
    () => tabIndex.value === 0 && !!partyStore.activeParty && partyStore.parties.get(partyStore.activeParty)?.seen === false,
    (unseenOnPartyTab) => {
        if (unseenOnPartyTab) partyLogic.markSeen(partyStore.activeParty!);
    },
    { immediate: true }
);

function getActivePartyMembers() {
    if (!partyStore.activeParty || !partyStore.parties.get(partyStore.activeParty)) return [];
    return partyStore.parties.get(partyStore.activeParty)!.members;
}
function getActivePartyInvites() {
    if (!partyStore.activeParty || !partyStore.parties.get(partyStore.activeParty)) return [];
    return partyStore.parties.get(partyStore.activeParty)!.invited;
}

const { partyTooLarge } = usePartySizeMatchmaking();

function getTeamSize(queue: string) {
    const playlist = matchmakingStore.playlists.find((p) => p.id === queue);
    return playlist ? playlist.teamSize : 0;
}
</script>

<style lang="scss" scoped>
.party-container {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
}
.party-panel,
.party-tabs {
    display: flex;
    flex-direction: column;
    flex: 1 1 0;
    min-height: 0;
}
.party-tabs :deep(.p-tabview-panels) {
    flex: 1 1 0;
    min-height: 0;
}
.party-tab-content,
.party-main {
    flex: 1 1 0;
    min-height: 0;
}
.party-main {
    align-items: stretch;
}
.mode-select {
    display: flex;
    flex-direction: column;
    flex: 1 1 0;
    min-height: 0;
    overflow: visible;
    align-items: center;
}
.mm-queue-button {
    flex: 1;
    display: flex;
    flex-direction: column;
    background-size: cover;
    background-position: center;
    background-repeat: no-repeat;
    font-size: var(--font-size-32);
    text-align: center;
    margin-top: var(--space-xl);
    transition: all 0.3s ease;
    filter: brightness(0.7) saturate(0.1);
    span {
        height: 100px;
        width: 484px;
        font-size: var(--font-size-32);
        text-transform: uppercase;
        font-weight: var(--font-weight-bold);
        align-content: center;
        filter: drop-shadow(3px 3px 5px var(--shadow-4));
    }
    &.classic {
        background-image: url("/src/renderer/assets/images/backgrounds/5.jpg");
    }
}

/* On hover/active */
.mm-queue-button:hover {
    z-index: 1;
    filter: brightness(1);
    box-shadow: 0 0 10px 5px var(--shadow-3);
}
.mm-queue-button.selected {
    flex: 1.5;
    z-index: 1;
    filter: brightness(1);
    // transform: scale(1.05);
    box-shadow: 0 0 10px 5px var(--shadow-3);
    border-color: var(--text-primary);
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
        bottom: 0px;
        left: 0px;
    }
    &.br {
        bottom: 0px;
        right: 0px;
        flex-wrap: wrap-reverse;
        justify-content: flex-end;
        max-width: 55%;
    }
}
.info:hover {
    opacity: 1;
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
.members-header {
    justify-content: space-between;
}
// A full party with invites out is wider than a small window. The names go on to further lines in the room beside the
// way out of the party, which keeps its place and its size.
.members-list {
    justify-content: space-evenly;
    flex: 4 1 0;
    min-width: 0;
    flex-wrap: wrap;
    gap: var(--space-md);
}
.members-group {
    flex-wrap: wrap;
    min-width: 0;
}
.leave-party {
    flex-shrink: 0;
    align-self: flex-start;
}
.unread-dot {
    // position: absolute;
    width: 10px;
    height: 10px;
    border-radius: var(--radius-round);
    // right: 17px;
    // bottom: 17px;
    background: var(--accent-danger);
    margin-left: var(--space-md);
}
.tab-header {
    font-size: var(--font-size-20);
    display: flex;
    flex-direction: row;
    align-items: center;
}

.queues {
    overflow-y: scroll;
    max-height: 400px;
}
</style>
