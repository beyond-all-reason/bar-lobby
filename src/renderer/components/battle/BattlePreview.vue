<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="flex-col gap-md fullheight">
        <MapOverviewCard :map="map" />
        <div class="teams scroll-container">
            <div v-if="isFFA">
                <div class="team-title">{{ t("lobby.components.battle.battlePreview.players") }}</div>
                <div class="contenders">
                    <template>
                        <template v-for="(contender, i) in battle.contenders" :key="`contender${i}`">
                            <BattlePreviewParticipant :contender="contender" />
                        </template>
                    </template>
                </div>
            </div>
            <!-- <div v-for="[teamId, contenders] in teams" v-else :key="`team${teamId}`">
                <div class="team-title">
                    <div>Team {{ teamId + 1 }}</div>
                </div>
                <div class="contenders">
                    <BattlePreviewParticipant v-for="contender in contenders" :key="contender.participantId" :contender="contender" />
                </div>
            </div> -->
            <div v-if="battle.spectators.length">
                <div class="team-title">{{ t("lobby.components.battle.battlePreview.spectators") }}</div>
                <div class="contenders">
                    <BattlePreviewParticipant
                        v-for="(spectator, spectatorIndex) in battle.spectators"
                        :key="`spectator${spectatorIndex}`"
                        :contender="spectator"
                    />
                </div>
            </div>
        </div>
        <div class="flex-row flex-bottom gap-md">
            <slot name="actions" :battle="battle"></slot>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import { useTypedI18n } from "@renderer/i18n";

import BattlePreviewParticipant from "@renderer/components/battle/BattlePreviewParticipant.vue";
import MapOverviewCard from "@renderer/components/maps/MapOverviewCard.vue";
import { OngoingBattle } from "@main/replays/replay";
import { useDexieLiveQueryWithDeps } from "@renderer/composables/useDexieLiveQuery";
import { db } from "@renderer/store/db";

const { t } = useTypedI18n();

const props = defineProps<{
    battle: OngoingBattle;
    showSpoilers?: boolean;
}>();

const map = useDexieLiveQueryWithDeps([() => props.battle], () => db.maps.get(props.battle.mapSpringName));

const isFFA = computed(() => {
    // TODO: get preset from spads/server
    return true;
});
</script>

<style lang="scss" scoped>
.teams {
    gap: var(--space-sm);
}
.team-title {
    display: flex;
    flex-direction: row;
    gap: var(--space-md);
    font-weight: var(--font-weight-medium);
    margin-bottom: var(--space-xs);
}
.contenders {
    display: flex;
    flex-direction: row;
    gap: var(--space-sm);
    flex-wrap: wrap;
}
.inline-icon {
    margin-top: var(--space-xs);
}
.trophy {
    color: var(--accent-primary);
    display: flex;
    align-self: center;
    margin-bottom: var(--space-xxs);
}
.check {
    color: var(--data-positive);
}
.cross {
    color: var(--accent-danger-text);
}
</style>
