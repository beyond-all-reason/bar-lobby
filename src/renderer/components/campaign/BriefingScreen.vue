<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The briefing: the mission's site, marked on the planet by the scene, tied by a thin line to the intel picture at the
bottom left for as long as the mark is to be seen; a speaker
and the line being spoken at the top right; the objectives under that; the mission in a paragraph; the new arsenal;
and START MISSION. The same screen serves a tutorial mission, which has no overview: one left part-way is continued
from here, with CONTINUE MISSION and RESTART MISSION in place of START MISSION. Each part is drawn only when the mission has it.

The title, the paragraph and a picture are the mission's own content. The rest is the pack's presentation material
for the mission (see @shared/mission-presentation), when the pack has any: the conversation, each line with its
speaker's portrait, its sound bite and maybe a picture that takes the intel picture's place while the line is said;
the objectives; the intel picture and its caption; and the units the mission introduces. `lines` given as an input
are said in place of the pack's.

NEXT LINE (Space) steps through the lines; one with a sound bite is followed by the next by itself, but for the last.
After the last line, or on SKIP BRIEFING (B), the conversation is over: the speaker and those two hints go, the sound
stops, and the rest stays until the mission is started. LOG (L) lists the lines shown so far, and stays once the conversation is over, with every line of it (see ConversationControls, which
draws the hints and takes the keys). Structure only; every value is a token.
-->

<template>
    <CampaignStage>
        <CampaignFrame :small="trackTitle" :large="mission?.title ?? ''" :leave-label="leaveLabel" @leave="leave">
            <Transition name="leader">
                <svg v-if="intel && leader" class="leader" aria-hidden="true">
                    <line v-bind="leader" />
                </svg>
            </Transition>

            <!--
            The hints are the conversation's: without one there is nothing to step through, skip or log. They outlast
            its last line, as the log is the only place the conversation can be read again.
            -->
            <ConversationControls
                ref="controls"
                v-if="heard.length"
                :key="onShow?.id"
                :lines="heard"
                :over="over"
                :skip-label="t('lobby.campaignFlow.skipBriefing')"
                @next="conversation.next()"
                @skip="conversation.end()"
            />

            <UiSpeaker v-if="said" v-bind="said">
                <template v-if="spoken?.portraitUrl" #portrait>
                    <img class="face" :src="spoken.portraitUrl" alt="" />
                </template>
            </UiSpeaker>

            <UiObjectives v-if="objectives.length" class="objectives" :title="t('lobby.campaignFlow.objectives')" :items="objectives" />

            <UiPictureBlock
                v-if="intel"
                ref="intelBlock"
                class="intel"
                :style="intel.pictureUrl ? { '--_picture': `url(${JSON.stringify(intel.pictureUrl)})` } : undefined"
                :heading="t('lobby.campaignFlow.intel')"
                :label="intel.caption"
            />

            <section v-if="mission?.description" class="mission" :class="{ 'is-above-arsenal': arsenal.length > 0 }">
                <h2 class="label">{{ t("lobby.campaignFlow.mission") }}</h2>
                <p class="text">{{ mission.description }}</p>
            </section>

            <section v-if="arsenal.length" class="arsenal">
                <h2 class="label">{{ t("lobby.campaignFlow.newArsenal") }}</h2>
                <div class="units">
                    <span v-for="(unit, index) in arsenal" :key="index" class="unit">
                        <span class="thumb" aria-hidden="true"><img v-if="unit.iconUrl" :src="unit.iconUrl" alt="" /></span>
                        <span class="unit-name">{{ unit.name }}</span>
                    </span>
                </div>
            </section>

            <template v-if="warning" #above>
                <p class="warning">{{ warning }}</p>
            </template>
            <template #action>
                <UiTenebriumButton v-if="continuable" :disabled="!!unplayable" @click="campaignFlowLogic.continueMission()">{{
                    t("lobby.campaignFlow.continueMission")
                }}</UiTenebriumButton>
                <UiTenebriumButton v-else :disabled="!!unplayable" @click="start">{{
                    t("lobby.campaignFlow.startMission")
                }}</UiTenebriumButton>
            </template>
            <template v-if="continuable" #below>
                <UiButton type="neutral" size="small" :disabled="!!unplayable" @click="campaignFlowLogic.start()">{{
                    t("lobby.campaignFlow.restartMission")
                }}</UiButton>
            </template>
        </CampaignFrame>
        <StartOverModal :item="startingOver" @started-over="campaignFlowLogic.start()" @close="startingOver = undefined" />
    </CampaignStage>
</template>

<script lang="ts" setup>
import { computed, ref, watch, type ComponentPublicInstance } from "vue";
import CampaignFrame from "@renderer/components/campaign/CampaignFrame.vue";
import CampaignStage from "@renderer/components/campaign/CampaignStage.vue";
import ConversationControls from "@renderer/components/campaign/ConversationControls.vue";
import StartOverModal from "@renderer/components/campaign/StartOverModal.vue";
import { useLeader } from "@renderer/components/campaign/leader";
import { missionContentOf } from "@renderer/components/campaign/mission-content";
import { useSpokenLines, type SpokenLine } from "@renderer/components/campaign/spoken-lines";
import UiButton from "@renderer/components/ui/UiButton.vue";
import UiObjectives from "@renderer/components/ui/UiObjectives.vue";
import UiPictureBlock from "@renderer/components/ui/UiPictureBlock.vue";
import UiSpeaker from "@renderer/components/ui/UiSpeaker.vue";
import UiTenebriumButton from "@renderer/components/ui/UiTenebriumButton.vue";
import { useContentText } from "@renderer/composables/useContentText";
import { useMissionPresentation } from "@renderer/composables/useMissionPresentation";
import { useSoundBite } from "@renderer/composables/useSoundBite";
import { useTypedI18n } from "@renderer/i18n";
import {
    campaignFlowLogic,
    currentCampaign,
    onShow,
    onTutorial,
    savedGame,
    tutorialOnShow,
    unplayableOf,
} from "@renderer/logic/campaign-flow";
import { scene } from "@renderer/logic/scene";
import { singleplayerLogic } from "@renderer/logic/singleplayer";
import { settingsStore } from "@renderer/store/settings.store";
import type { SingleplayerScenario } from "@shared/content/singleplayer";

// A conversation to say in place of the one the pack has for the mission.
const props = defineProps<{ lines?: SpokenLine[] }>();

const { t, locale } = useTypedI18n();
const text = useContentText();

// What the mission's own content has to show, in the lobby's language.
const mission = computed(() => onShow.value && missionContentOf(onShow.value, locale.value));
// What the pack adds for the mission's briefing, if anything.
const presentation = useMissionPresentation();
const briefing = computed(() => presentation.value?.briefing);
const trackTitle = computed(() =>
    currentCampaign.value
        ? text(currentCampaign.value.config.titleKey, currentCampaign.value.language)
        : t("lobby.campaignFlow.tutorialKicker")
);

// From a tutorial mission, back to its planet; from a campaign's, out of the campaign.
const leaveLabel = computed(() => (onTutorial.value ? t("lobby.campaignFlow.backToPlanet") : t("lobby.campaignFlow.leaveCampaign")));
function leave() {
    if (onTutorial.value) campaignFlowLogic.back();
    else campaignFlowLogic.toSelect();
}

// Said to its end or skipped, the conversation is over for as long as this mission's briefing is up: nothing is
// being said, and the rest of the briefing stays until the mission is started.
const conversation = useSpokenLines(() => props.lines ?? briefing.value?.lines);
const { said, spoken, heard, over } = conversation;
watch(
    () => onShow.value?.id,
    () => conversation.restart()
);
// The line's sound bite plays while the line is on show, and stops with it. Heard to its end, the next line
// follows, once the log is closed if it is open.
const controls = ref<InstanceType<typeof ConversationControls>>();
useSoundBite(
    () => spoken.value?.soundUrl,
    () => conversation.at.value,
    () => conversation.nextUnlessLast(),
    () => controls.value?.logOpen
);

const objectives = computed(() => (briefing.value?.objectives ?? []).map((text) => ({ text })));
const arsenal = computed(() => briefing.value?.arsenal ?? []);
// The picture at the bottom left: the one that goes with the line being said, or else the pack's intel picture with
// its caption, or else the mission's own picture. None when there is nothing to put there.
const intel = computed(() => {
    if (spoken.value?.pictureUrl) return { pictureUrl: spoken.value.pictureUrl, caption: undefined };
    const pictureUrl = briefing.value?.intel?.pictureUrl ?? mission.value?.pictureUrl;
    const caption = briefing.value?.intel?.caption;
    return pictureUrl || caption ? { pictureUrl, caption } : undefined;
});

const intelBlock = ref<ComponentPublicInstance>();
const leader = useLeader(() => scene.mark, intelBlock);

// In development a mission that cannot be launched can still be passed or failed by hand on the next screen.
const unplayable = computed(() => {
    const reason = unplayableOf(onShow.value?.id);
    return reason && !settingsStore.devMode ? t(reason.key, reason.params) : undefined;
});

// A tutorial mission's own saved game. A campaign's is continued from the overview of the mission it is of.
const suspended = computed(() => (onTutorial.value ? savedGame.value : undefined));
// A tutorial mission's progress is its own too, and where it can't be read main launches nothing, from a saved game
// or not. A campaign says so on campaign select.
const saveProblem = computed(() => tutorialOnShow.value && singleplayerLogic.saveProblem(tutorialOnShow.value));
const continuable = computed(() => !!suspended.value && !suspended.value.unusable && !saveProblem.value);
const warning = computed(() => {
    if (unplayable.value) return unplayable.value;
    if (saveProblem.value) return t(saveProblem.value);
    const unusable = suspended.value?.unusable;
    return unusable && t(singleplayerLogic.suspendedUnusableText(unusable));
});

// The tutorial mission the player is asked to start over.
const startingOver = ref<SingleplayerScenario>();
async function start() {
    if (saveProblem.value) {
        // Read again first, so a save that can be read by now isn't offered to be deleted.
        await singleplayerLogic.loadSaves();
        if (saveProblem.value) {
            startingOver.value = tutorialOnShow.value;
            return;
        }
        // The saved game can be continued after all, which is now offered.
        if (continuable.value) return;
    }
    campaignFlowLogic.start();
}
</script>

<style lang="scss" scoped>
.leader {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    // A window wider or taller than the stage has the planet, and so the site's mark, beyond the stage's edges.
    overflow: visible;
    stroke: var(--briefing-leader);
    stroke-width: var(--briefing-leader-width);
    pointer-events: none;
}

// The line comes in the time the site's mark takes to draw in, and goes in the time the mark takes to fade.
.leader-enter-active {
    transition: opacity var(--site-marker-draw-in);
}

.leader-leave-active {
    transition: opacity var(--site-marker-fade-out);
}

.leader-enter-from,
.leader-leave-to {
    opacity: 0;
}

// The speaker's portrait fills its frame.
.face {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.campaign-frame > .objectives {
    position: absolute;
    left: var(--briefing-objectives-left);
    top: var(--briefing-objectives-top);
    width: var(--briefing-objectives-width);
}

.campaign-frame > .intel {
    position: absolute;
    left: var(--briefing-intel-left);
    top: var(--briefing-intel-top);
    width: var(--briefing-intel-width);
    height: var(--briefing-intel-height);
}

// The mission's own picture.
.intel :deep(.picture) {
    background-image: var(--_picture);
    background-size: cover;
    background-position: center;
}

.mission,
.arsenal {
    position: absolute;
    display: flex;
    flex-direction: column;
    gap: var(--briefing-label-gap);
    font-family: var(--overview-font);
}

// From its place down to the mark on the necklace and no further: a long description scrolls inside.
.mission {
    left: var(--briefing-mission-left);
    top: var(--briefing-mission-top);
    width: var(--briefing-mission-width);
    max-height: calc(
        var(--necklace-top) + var(--necklace-track-top) - var(--necklace-mark-width) /
            2 - var(--briefing-mission-top) - var(--briefing-label-gap)
    );
    // With the arsenal under it, down to the arsenal.
    &.is-above-arsenal {
        max-height: calc(var(--briefing-arsenal-top) - var(--briefing-mission-top) - var(--briefing-label-gap));
    }
}

.arsenal {
    left: var(--briefing-arsenal-left);
    top: var(--briefing-arsenal-top);
    width: var(--briefing-mission-width);
}

.label {
    margin: 0;
    font-size: var(--briefing-label-size);
    font-weight: var(--briefing-label-weight);
    letter-spacing: var(--briefing-label-tracking);
    color: var(--briefing-label);
    text-transform: var(--briefing-label-case);
}

.text {
    min-height: 0;
    margin: 0;
    overflow-y: auto;
    font-size: var(--briefing-text-size);
    line-height: var(--briefing-text-line);
    color: var(--briefing-text);
    // The content's own line breaks are kept, and a word longer than the column is broken.
    white-space: pre-line;
    overflow-wrap: anywhere;
    // The frame lets clicks through to the scene; the text takes them so it can be scrolled.
    pointer-events: auto;
}

.units {
    display: flex;
    flex-wrap: wrap;
    gap: var(--briefing-arsenal-gap);
}

// As wide as its picture: a longer name wraps under it.
.unit {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--briefing-label-gap);
    width: var(--briefing-unit-size);
}

.thumb {
    width: var(--briefing-unit-size);
    height: var(--briefing-unit-size);
    background: var(--briefing-unit-fill);
    img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
}

.unit-name {
    font-size: var(--briefing-unit-name-size);
    color: var(--briefing-unit-name);
    text-align: center;
    overflow-wrap: anywhere;
}

.warning {
    margin: 0;
    font-family: var(--overview-font);
    font-size: var(--briefing-text-size);
    color: var(--campaign-warning);
}
</style>
