<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The results, on the debrief's view: the parts pop in one after another over the dimmed planet. Victory: the outcome,
the mission, the difficulty, the rank as three large diamonds with the difficulty named under its diamond, what is
new in the codex, and MAIN MENU, BATTLE STATS, REPLAY MISSION and the way on. Defeat: no rank and a tip in its place,
and BATTLE STATS, BACK TO CAMPAIGN and RESTART MISSION. BATTLE STATS is drawn and inert.

A victory comes here from the debrief's conversation, which is over by then. LOG (L) stays at the top right, where the
debrief had it, and lists every line of that conversation (see ConversationControls); there is no hint for a next line
or a skip, as nothing is left to say.

The codex entries and the tip are the pack's presentation material for the mission (see
@shared/mission-presentation), each drawn only when the pack has it.

The mission time, the rewards and the objectives are the game's to tell, as `result`. The client reads nothing back
from the game yet beyond victory or defeat, so nothing passes a result today and none of the three is drawn; each is
drawn when the result has it. Structure only; every value is a token.
-->

<template>
    <CampaignStage>
        <div class="results" :class="won ? 'is-victory' : 'is-defeat'">
            <div class="dim" aria-hidden="true"></div>

            <h1 class="word pop" :style="{ '--_i': 0 }">{{ won ? t("lobby.campaignFlow.victory") : t("lobby.campaignFlow.defeat") }}</h1>
            <p class="name pop" :style="{ '--_i': 1 }">{{ mission?.title }}</p>
            <p v-if="meta" class="meta pop" :style="{ '--_i': 1 }">{{ meta }}</p>

            <template v-if="won">
                <section class="rank pop" :style="{ '--_i': 2 }">
                    <h2 class="label">{{ t("lobby.campaignFlow.missionRank") }}</h2>
                    <div class="diamonds">
                        <span v-for="n in 3" :key="n" class="diamond" :class="{ 'is-earned': n <= rank }">
                            <span class="shape" aria-hidden="true"></span>
                            <span v-if="n === rank" class="diamond-name">{{ difficultyName }}</span>
                        </span>
                    </div>
                </section>
                <section v-if="rewards.length" class="rewards pop" :style="{ '--_i': 3 }">
                    <h2 class="label">{{ t("lobby.campaignFlow.rewards") }}</h2>
                    <ul class="reward-list">
                        <li v-for="(reward, index) in rewards" :key="index" class="reward">
                            <span class="reward-title">{{ reward.title }}</span>
                            <span v-if="reward.text" class="reward-text">{{ reward.text }}</span>
                        </li>
                    </ul>
                </section>
            </template>
            <template v-else>
                <h2 class="label no-rank pop" :style="{ '--_i': 2 }">{{ t("lobby.campaignFlow.noRankTitle") }}</h2>
                <UiPanel class="tip pop" type="panel" :style="{ '--_i': 2 }">
                    <p class="tip-lead">{{ t("lobby.campaignFlow.noRank") }}</p>
                    <p v-if="defeatTip" class="tip-text">{{ defeatTip }}</p>
                </UiPanel>
            </template>

            <div v-if="objectives.length || codex.length" class="side pop" :style="{ '--_i': 4 }">
                <UiObjectives v-if="objectives.length" :title="t('lobby.campaignFlow.objectives')" :items="objectives" tall />
                <section v-if="codex.length" class="codex">
                    <h2 class="label">{{ t("lobby.campaignFlow.codex") }}</h2>
                    <div class="entries">
                        <span v-for="(entry, index) in codex" :key="index" class="entry">
                            <span class="thumb" aria-hidden="true"><img v-if="entry.iconUrl" :src="entry.iconUrl" alt="" /></span>
                            <span class="entry-text">
                                <span v-if="entry.kind" class="entry-kicker">{{ entry.kind }}</span>
                                <span class="entry-name">{{ entry.name }}</span>
                            </span>
                        </span>
                    </div>
                </section>
            </div>

            <div class="foot pop" :style="{ '--_i': 5 }">
                <div v-if="campaignFlow.unsaved" class="unsaved">
                    <p class="warning">{{ t(campaignFlow.unsaved.error) }}</p>
                    <UiButton type="neutral" size="small" :disabled="campaignFlow.savingAgain" @click="campaignFlowLogic.saveAgain()">{{
                        t("lobby.campaignFlow.trySavingAgain")
                    }}</UiButton>
                </div>
                <div class="buttons">
                    <template v-if="won">
                        <UiButton type="neutral" size="small" @click="toMainMenu">{{ t("lobby.campaignFlow.mainMenu") }}</UiButton>
                        <UiButton type="neutral" size="small" disabled>{{ t("lobby.campaignFlow.battleStats") }}</UiButton>
                        <UiButton type="neutral" size="small" @click="campaignFlowLogic.retry()">{{
                            t("lobby.campaignFlow.replayMission")
                        }}</UiButton>
                        <UiTenebriumButton @click="campaignFlowLogic.next()">{{ onward }}</UiTenebriumButton>
                    </template>
                    <template v-else>
                        <UiButton type="neutral" size="small" disabled>{{ t("lobby.campaignFlow.battleStats") }}</UiButton>
                        <UiButton type="neutral" size="small" @click="campaignFlowLogic.next()">{{
                            t("lobby.campaignFlow.backToCampaign")
                        }}</UiButton>
                        <UiTenebriumButton @click="campaignFlowLogic.retry()">{{
                            t("lobby.campaignFlow.restartMission")
                        }}</UiTenebriumButton>
                    </template>
                </div>
            </div>

            <ConversationControls v-if="told.length" :lines="told" over />
        </div>
    </CampaignStage>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import { useRouter } from "vue-router";
import CampaignStage from "@renderer/components/campaign/CampaignStage.vue";
import ConversationControls from "@renderer/components/campaign/ConversationControls.vue";
import { missionContentOf } from "@renderer/components/campaign/mission-content";
import { clockOf, type ShownMissionResult } from "@renderer/components/campaign/mission-result";
import { rankOf } from "@renderer/components/campaign/pearls";
import { spokenLinesOf } from "@renderer/components/campaign/spoken-lines";
import UiButton from "@renderer/components/ui/UiButton.vue";
import UiObjectives from "@renderer/components/ui/UiObjectives.vue";
import UiPanel from "@renderer/components/ui/UiPanel.vue";
import UiTenebriumButton from "@renderer/components/ui/UiTenebriumButton.vue";
import { useMissionPresentation } from "@renderer/composables/useMissionPresentation";
import { useTypedI18n } from "@renderer/i18n";
import { campaignFlow, campaignFlowLogic, difficulty, finished, onShow, onTutorial } from "@renderer/logic/campaign-flow";
import { singleplayerLogic } from "@renderer/logic/singleplayer";

// What the game said of the mission, when it has been read back: the mission time today.
const props = defineProps<{ result?: ShownMissionResult }>();

const { t, locale } = useTypedI18n();
const router = useRouter();

// The results have been seen, so coming back is to campaign select. Reset only once the page has changed: the flow's
// place is written to the address while the campaign is on show, which would call the change off. A result still to be
// saved stays, as the player may be off to delete the save that can't take it.
async function toMainMenu() {
    await router.push("/play/menu");
    if (!campaignFlow.unsaved) campaignFlowLogic.toSelect();
}

const won = computed(() => campaignFlow.outcome === "victory");
const mission = computed(() => onShow.value && missionContentOf(onShow.value, locale.value));
const chosen = computed(() => difficulty.chosen());
const difficultyName = computed(() => (chosen.value ? t(singleplayerLogic.difficultyName(chosen.value)) : ""));
const rank = computed(() => (chosen.value ? rankOf(chosen.value) : 0));

// The line under the mission's name: the difficulty it was played at and how long it ran, whichever are known.
const meta = computed(() => {
    const difficultyText = chosen.value ? t("lobby.campaignFlow.difficultyPlayed", { difficulty: difficultyName.value }) : undefined;
    const clock = props.result?.durationMs === undefined ? undefined : clockOf(props.result.durationMs);
    const time = clock && t("lobby.campaignFlow.missionTime", { time: clock });
    return difficultyText && time ? t("lobby.campaignFlow.resultsMeta", { difficulty: difficultyText, time }) : (difficultyText ?? time);
});
const rewards = computed(() => props.result?.rewards ?? []);
const objectives = computed(() => props.result?.objectives ?? []);

// What the pack adds to the mission's results, if anything: what a victory puts in the codex, and a tip for a defeat.
const presentation = useMissionPresentation();
const codex = computed(() => (won.value ? (presentation.value?.results?.codex ?? []) : []));
const defeatTip = computed(() => presentation.value?.results?.defeatTip);
// What the debrief said on the way here, all of it, for the log. A defeat has no debrief.
const told = computed(() => (won.value ? spokenLinesOf(presentation.value?.debrief?.lines) : []));

// After a track's last mission: the tutorial leads on to campaign select; a campaign back to its overview. A win that
// wasn't saved has opened no next mission, so it leads back to where the track is played from.
const onward = computed(() => {
    if (!finished.value && campaignFlow.unsaved) {
        return onTutorial.value ? t("lobby.campaignFlow.backToPlanet") : t("lobby.campaignFlow.backToCampaign");
    }
    if (!finished.value) return t("lobby.campaignFlow.nextMissionButton");
    return onTutorial.value ? t("lobby.campaignFlow.toCampaignSelect") : t("lobby.campaignFlow.backToCampaign");
});
</script>

<style lang="scss" scoped>
.results {
    --_word: var(--results-word-victory);

    position: absolute;
    inset: 0;
    font-family: var(--overview-font);
    pointer-events: none;
    &.is-defeat {
        --_word: var(--results-word-defeat);
    }
}

.dim {
    position: absolute;
    // The whole window, not only the frame.
    inset: var(--pin-top) var(--pin-left);
    background: var(--results-dim);
    animation: results-pop var(--results-pop) var(--motion-press-easing) backwards;
}

// The parts pop in one after another.
.pop {
    animation: results-pop var(--results-pop) var(--motion-press-easing) calc(var(--_i) * var(--results-pop-step)) backwards;
}

@keyframes results-pop {
    from {
        opacity: 0;
    }
}

.word,
.name,
.meta,
.rank,
.rewards,
.no-rank,
.side,
.foot {
    position: absolute;
    margin: 0;
}

.word,
.name,
.meta,
.rank,
.rewards,
.no-rank {
    left: var(--results-left);
}

.word {
    top: var(--results-word-top);
    font-family: var(--results-word-font);
    font-size: var(--results-word-size);
    font-weight: var(--results-word-weight);
    letter-spacing: var(--results-word-tracking);
    color: var(--_word);
    text-transform: var(--results-word-case);
}

// One line, kept clear of the column at the right: a title too long for it is cut short with an ellipsis.
.name {
    top: var(--results-name-top);
    max-width: calc(
        var(--stage-width) - var(--results-left) - var(--results-right) - var(--results-objectives-width) - var(--results-rank-gap)
    );
    overflow: hidden;
    font-size: var(--results-name-size);
    color: var(--results-name);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.meta {
    top: var(--results-meta-top);
    font-size: var(--results-meta-size);
    color: var(--results-meta);
    white-space: pre;
}

.label {
    margin: 0;
    font-size: var(--results-label-size);
    font-weight: var(--results-label-weight);
    letter-spacing: var(--results-label-tracking);
    color: var(--results-label);
    text-transform: var(--results-label-case);
}

.rank,
.no-rank {
    top: var(--results-rank-top);
}

.rank,
.rewards {
    display: flex;
    flex-direction: column;
    gap: var(--results-rank-gap);
}

.diamonds {
    display: flex;
    gap: var(--results-diamond-gap);
    padding-left: var(--results-diamond-gap);
}

.diamond {
    position: relative;
    width: var(--results-diamond-size);
    height: var(--results-diamond-size);
}

// An empty diamond is the outline of one: the fill clipped to the shape, with the same shape cut from its middle.
.shape {
    position: absolute;
    inset: 0;
    clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
    background: var(--results-diamond-empty);
    &::after {
        content: "";
        position: absolute;
        inset: var(--results-diamond-empty-width);
        clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
        background: var(--bg);
    }
}

.diamond.is-earned .shape {
    background: var(--rank-earned);
    &::after {
        content: none;
    }
}

.diamond-name {
    position: absolute;
    left: 50%;
    top: calc(100% + var(--results-diamond-name-gap));
    font-size: var(--results-diamond-name-size);
    color: var(--results-diamond-name);
    translate: -50% 0;
    white-space: nowrap;
}

.rewards {
    top: var(--results-rewards-top);
    width: var(--results-rewards-width);
}

.reward-list {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--results-rewards-gap-y) var(--results-rewards-gap-x);
    margin: 0;
    padding: 0;
    list-style: none;
}

.reward {
    display: flex;
    flex-direction: column;
    gap: var(--results-reward-gap);
}

.reward-title {
    font-size: var(--results-reward-title-size);
    font-weight: var(--results-label-weight);
    color: var(--results-reward-title);
}

.reward-text {
    padding-left: var(--results-reward-indent);
    font-size: var(--results-reward-text-size);
    color: var(--results-reward-text);
}

.results > .tip {
    position: absolute;
    left: var(--results-left);
    top: var(--results-tip-top);
    width: var(--results-tip-width);
    box-sizing: border-box;
}

.tip-lead,
.tip-text {
    margin: 0;
}

.tip-lead {
    font-size: var(--results-tip-size);
    color: var(--results-name);
}

.tip-text {
    margin-top: var(--results-tip-gap);
    font-size: var(--results-reward-text-size);
    color: var(--results-tip);
}

.side {
    right: var(--results-right);
    top: var(--results-objectives-top);
    display: flex;
    flex-direction: column;
    gap: var(--results-codex-gap);
    width: var(--results-objectives-width);
}

.codex {
    display: flex;
    flex-direction: column;
    gap: var(--results-tip-gap);
}

.entries {
    display: flex;
    flex-wrap: wrap;
    gap: var(--results-codex-gap);
}

.entry {
    display: flex;
    align-items: center;
    gap: var(--results-codex-entry-gap);
}

.thumb {
    flex: none;
    width: var(--results-codex-thumb);
    height: var(--results-codex-thumb);
    background: var(--objectives-icon-fill);
    img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
}

.entry-text {
    display: flex;
    flex-direction: column;
    gap: var(--results-reward-gap);
}

.entry-kicker {
    font-size: var(--results-codex-kicker-size);
    font-weight: var(--results-label-weight);
    letter-spacing: var(--results-label-tracking);
    color: var(--results-meta);
    text-transform: var(--results-label-case);
}

.entry-name {
    font-size: var(--results-codex-name-size);
    font-weight: var(--results-label-weight);
    color: var(--results-name);
}

.foot {
    right: var(--results-right);
    bottom: var(--results-buttons-bottom);
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--results-tip-gap);
    pointer-events: auto;
    // At the window's bottom right corner.
    translate: var(--pin-right) var(--pin-bottom);
}

.buttons {
    display: flex;
    align-items: stretch;
    gap: var(--results-buttons-gap);
}

.unsaved {
    display: flex;
    align-items: center;
    gap: var(--results-buttons-gap);
    max-width: var(--results-objectives-width);
}

.warning {
    margin: 0;
    font-size: var(--briefing-text-size);
    color: var(--campaign-warning);
}

@media (prefers-reduced-motion: reduce) {
    .dim,
    .pop {
        animation: none;
    }
}
</style>
