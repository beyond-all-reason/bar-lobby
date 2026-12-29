<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <!-- The actions keep their place at the bottom. The tabs take the height that leaves, and what a tab holds scrolls
    inside it when the window is short. -->
    <div class="replay-preview flex-col gap-md fullheight">
        <TabView class="tabs">
            <TabPanel header="Map">
                <ReplayPreviewMap :replay="replay" />
            </TabPanel>
            <TabPanel header="Details">
                <div class="scroll-container flex-col" style="height: 550px">
                    <div class="teams padding-bottom-sm">
                        <div v-if="isFFA">
                            <div class="team-title">{{ t("lobby.components.battle.replayPreview.players") }}</div>
                            <div class="contenders">
                                <template v-for="(contender, i) in replay?.contenders" :key="`contender${i}`">
                                    <BattlePreviewParticipant :contender="contender" />
                                    <Icon
                                        v-if="replay?.winningTeamId === contender.allyTeamId && showSpoilers"
                                        class="trophy"
                                        :icon="trophyVariant"
                                        height="18"
                                    />
                                </template>
                            </div>
                        </div>
                        <div v-for="[teamId, contenders] in teams" v-else :key="`team${teamId}`">
                            <div class="team-title">
                                <div>Team {{ teamId + 1 }}</div>
                                <Icon
                                    v-if="replay?.winningTeamId === teamId && showSpoilers"
                                    class="trophy"
                                    :icon="trophyVariant"
                                    height="18"
                                />
                            </div>
                            <div class="contenders">
                                <BattlePreviewParticipant
                                    v-for="(contender, contenderIndex) in contenders"
                                    :key="`contender${contenderIndex}`"
                                    :contender="contender"
                                />
                            </div>
                        </div>
                        <div v-if="replay?.spectators.length">
                            <div class="team-title">{{ t("lobby.components.battle.replayPreview.spectators") }}</div>
                            <div class="contenders">
                                <BattlePreviewParticipant
                                    v-for="(spectator, spectatorIndex) in replay.spectators"
                                    :key="`spectator${spectatorIndex}`"
                                    :contender="spectator"
                                />
                            </div>
                        </div>
                    </div>
                    <hr class="margin-top-md margin-bottom-md divider" />
                    <div class="padding-top-sm">
                        <div v-for="(item, index) in extraDetails" :key="index">
                            <div>
                                <div :class="getStripeResult(index)">
                                    <div class="margin-left-sm padding-top-sm padding-bottom-sm">
                                        <p class="txt-xs">
                                            <b>{{ item.title }}</b>
                                        </p>
                                    </div>
                                    <div class="margin-right-sm padding-top-sm padding-bottom-sm txt-right">
                                        <p class="txt-xs">{{ item.data }}</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </TabPanel>
        </TabView>
        <div class="actions flex-bottom gap-md padding-left-md padding-right-md">
            <slot name="actions" :replay="replay"></slot>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { Icon } from "@iconify/vue";
import trophyVariant from "@iconify-icons/mdi/trophy-variant";
import { computed } from "vue";
import { useTypedI18n } from "@renderer/i18n";
import BattlePreviewParticipant from "@renderer/components/battle/BattlePreviewParticipant.vue";
import { Replay } from "@main/replays/replay";
import ReplayPreviewMap from "@renderer/components/maps/ReplayPreviewMap.vue";
import type { DemoModel } from "sdfz-demo-parser";
import TabView from "@renderer/components/common/TabView.vue";
import TabPanel from "primevue/tabpanel";

const { t } = useTypedI18n();

const props = defineProps<{
    replay: Replay;
    showSpoilers?: boolean;
}>();

const isFFA = computed(() => {
    return props.replay?.preset === "ffa";
});

const teams = computed<Map<number, (DemoModel.Info.Player | DemoModel.Info.AI)[]>>(() => {
    if (!props.replay) {
        return new Map();
    }
    const teams = Map.groupBy(props.replay.contenders, (contender) => contender.allyTeamId);
    const sortedTeams = new Map([...teams.entries()].sort());
    return sortedTeams;
});

// The space will scroll if enough items are added to this list.
const extraDetails = computed(() => {
    return [
        {
            title: t("lobby.components.battle.replayPreview.engineVersion"),
            data: props.replay.engineVersion,
        },
        {
            title: t("lobby.components.battle.replayPreview.gameVersion"),
            data: props.replay.gameVersion,
        },
    ];
});

function getStripeResult(index: number) {
    return index & 1 ? "datagrid" : "datagrid datagridstripe";
}
</script>

<style lang="scss" scoped>
// The tabs had the whole height of the panel as their limit, with the actions after them: in a short window the
// actions were pushed out of the panel, behind the bottom bar. Now the tabs shrink to what the actions leave, and
// what a tab holds shrinks with them: the map gets smaller, and the details scroll in their own list.
.replay-preview {
    min-height: 0;
    > .tabs {
        display: flex;
        flex-direction: column;
        flex: 0 1 auto;
        min-height: 0;
        :deep(.p-tabview-panels) {
            flex: 1 1 auto;
            min-height: 0;
            // Not a scroller itself. One that scrolls when it has to is measured with its scrollbar while the tabs'
            // own height is worked out, which made the map smaller by the scrollbar's width even with room to spare.
            overflow-y: hidden;
        }
    }
    > .actions {
        flex: none;
    }
}
.teams {
    gap: var(--space-sm);
    height: auto;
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
.datagrid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    height: auto;
}
.datagridstripe {
    background-color: var(--scrim-1);
}
.autoheight {
    height: auto;
}
.divider {
    background: var(--surface-5);
}
</style>
