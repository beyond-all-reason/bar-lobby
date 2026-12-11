<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div
        :key="`team${teamId}`"
        class="group"
        :class="{
            raptor: isRaptorTeam(teamId),
            scavenger: isScavengerTeam(teamId),
        }"
        data-type="group"
        @dragenter.prevent="onDragEnter($event, teamId)"
        @dragover.prevent
        @drop="onDrop($event, teamId)"
    >
        <div class="group-header flex-row flex-center-items gap-md">
            <div class="title">{{ title }}</div>
            <div class="member-count" v-if="!isRaptorTeam(teamId) && !isScavengerTeam(teamId)">
                {{ t("lobby.components.battle.teamComponent.players", { count: memberCount, maxCount: maxPlayersPerTeam }) }}
            </div>
            <Button class="slim black" @click="addBotClicked(teamId)" v-if="!isRaptorTeam(teamId) && !isScavengerTeam(teamId)">
                {{ t("lobby.components.battle.teamComponent.addBot") }}
            </Button>
            <!-- <Button v-if="showJoin" class="slim black" @click="onJoinClicked(teamId)">Join</Button> -->
        </div>

        <button v-if="memberCount === 0" class="add-bot-button" @click="addBotClicked(teamId)">
            {{ t("lobby.components.battle.teamComponent.addBot") }}
        </button>

        <div
            v-for="member in battleWithMetadataStore.teams[teamId].participants"
            :key="member.id"
            :draggable="!isRaptorTeam(teamId) && !isScavengerTeam(teamId)"
            @dragstart="onDragStart($event, member)"
            @dragend="onDragEnd()"
            class="participant"
        >
            <PlayerParticipant v-if="isPlayer(member)" :player="member" />
            <BotParticipant v-else-if="isBot(member)" :bot="member" :team-id="teamId" />
        </div>
        <div v-if="!isRaptorTeam(teamId) && !isScavengerTeam(teamId)">
            <div v-for="(_, i) in getAmountOfJoinButtons(maxPlayersPerTeam, memberCount)" :key="i">
                <button class="join-button" :class="{ first: i === 0 }" @click="onJoinClicked(teamId)">
                    {{ t("lobby.components.battle.teamComponent.join") }}
                </button>
            </div>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import { useTypedI18n } from "@renderer/i18n";

import BotParticipant from "@renderer/components/battle/BotParticipant.vue";
import PlayerParticipant from "@renderer/components/battle/PlayerParticipant.vue";
import Button from "@renderer/components/controls/Button.vue";
import { Bot, isBot, isPlayer, isRaptor, isScavenger, Player } from "@main/game/battle/battle-types";
import { battleLogic } from "@renderer/logic/battle";
import { battleWithMetadataStore } from "@renderer/store/battle.store";

const { t } = useTypedI18n();

const props = defineProps<{
    teamId: string;
}>();

const title = computed(() =>
    isScavengerTeam(props.teamId)
        ? t("lobby.components.battle.teamComponent.scavengers")
        : isRaptorTeam(props.teamId)
          ? t("lobby.components.battle.teamComponent.raptors")
          : t("lobby.components.battle.teamComponent.teamId", { id: Number(props.teamId) + 1 })
);

const memberCount = computed(() => {
    return battleWithMetadataStore.teams[props.teamId]?.participants.length || 0;
});

const maxPlayersPerTeam = computed(() => {
    if (!battleWithMetadataStore.battleOptions.map) return 1;
    return battleLogic.getMaxPlayersPerTeam();
});

function isRaptorTeam(teamId: string) {
    return battleWithMetadataStore.teams[Number(teamId)].participants.some((member) => isBot(member) && isRaptor(member));
}
function isScavengerTeam(teamId: string) {
    return battleWithMetadataStore.teams[Number(teamId)]?.participants.some((member) => isBot(member) && isScavenger(member));
}

function getAmountOfJoinButtons(maxPlayersPerTeam: number | undefined, memberCount: number) {
    if (!maxPlayersPerTeam) return 1;

    // notice that we can have more members than the max players so that it can be negative
    const amount = maxPlayersPerTeam - memberCount;

    // we only return positive amount, otherwise we return 0 so that
    // we don't render any join buttons because the team is full or over full at this point
    if (amount > 0) return amount;
    return 0;
}

// const showJoin = computed(() => {
//     return props.teamId !== me.battleRoomState.teamId;
// });

const emit = defineEmits(["addBotClicked", "onJoinClicked", "onDragStart", "onDragEnd", "onDragEnter", "onDrop"]);
function addBotClicked(teamId: string) {
    emit("addBotClicked", teamId);
}

function onJoinClicked(teamId: string) {
    emit("onJoinClicked", teamId);
}

function onDragStart(event: DragEvent, member: Player | Bot) {
    emit("onDragStart", event, member);
}

function onDragEnd() {
    if (isRaptorTeam(props.teamId) || isScavengerTeam(props.teamId)) return;
    emit("onDragEnd");
}

function onDragEnter(event: DragEvent, teamId: string) {
    if (isRaptorTeam(props.teamId) || isScavengerTeam(props.teamId)) return;
    emit("onDragEnter", event, teamId);
}

function onDrop(event: DragEvent, teamId: string) {
    if (isRaptorTeam(props.teamId) || isScavengerTeam(props.teamId)) return;
    emit("onDrop", event, teamId);
}
</script>

<style lang="scss" scoped>
.group {
    border: 1px inset var(--line-subtle);
    background: var(--scrim-3);
    min-height: 100px;
    padding: var(--space-md);
    position: relative;
    display: flex;
    flex-direction: column;
    &.highlight {
        &:before {
            width: 100%;
            height: 100%;
            background: var(--surface-2);
        }
    }
    &.highlight-error {
        &:before {
            width: 100%;
            height: 100%;
            background: color-mix(in srgb, var(--accent-danger) 10%, transparent);
        }
    }
    &.raptor {
        border-color: var(--accent-danger);
        background-image: url("/src/renderer/assets/images/modes/raptors.jpg");
        background-position: center;
        background-repeat: no-repeat;
        background-size: cover;
    }
    &.scavenger {
        border-color: var(--state-choice);
        background-image: url("/src/renderer/assets/images/modes/scavengers.webp");
        background-position: center;
        background-repeat: no-repeat;
        background-size: cover;
    }
}

.group-header {
    margin-bottom: var(--space-sm);
}

.participant {
    height: 46px;
}

.title {
    font-size: var(--font-size-20);
    filter: drop-shadow(2px 2px 2px var(--shadow-4));
}

.member-count {
    filter: drop-shadow(2px 2px 2px var(--shadow-4));
    display: inline-block;
    vertical-align: middle;
}

.team-members {
    display: flex;
    flex-direction: column;
    gap: var(--space-xs);
    flex-wrap: wrap;
    margin-top: var(--space-sm);
}

.join-button {
    height: 46px;
    &.first {
        border-top: none;
    }
    border-top: 1px solid var(--line-subtle);
    padding: var(--space-md);
    width: 100%;
    text-align: center;
    text-transform: uppercase;
    font-size: 1.2em;
    color: var(--text-disabled);
    cursor: pointer;
    transition: all 0.3s;
    box-shadow: inset 0 0 10px var(--shadow-4);
    &:hover {
        color: var(--text-primary);
        background-color: var(--surface-1);
    }
}

.add-bot-button {
    height: 46px;
    width: 100%;

    border: 1px solid color-mix(in srgb, var(--accent-danger) 40%, transparent);

    padding: var(--space-md);
    margin-bottom: var(--space-sm);

    text-align: center;
    text-transform: uppercase;
    font-size: 1.2em;

    color: color-mix(in srgb, var(--accent-danger-text) 70%, transparent);
    cursor: pointer;
    transition: all 0.3s;
    box-shadow: inset 0 0 10px var(--shadow-4);

    &:hover {
        color: var(--text-primary);
        background-color: var(--surface-1);
        border-color: var(--line-strong);
    }
}
</style>
