<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The debrief's dialogue, told after a victory and before the results: the briefing's layout with less on it. The
title plate, a speaker and the line being spoken, and a battle report picture tied to the mission's site. No
necklace, no difficulty, no main action. A click anywhere or NEXT LINE (Space) steps through the lines; after the last,
or on SKIP TO RESULTS (B), the results. LOG (L) lists the lines shown so far (see ConversationControls, which draws the
hints and takes the keys); the results keep it, with every line, once the conversation is over.

The conversation and the battle report are the pack's presentation material for the mission (see
@shared/mission-presentation), each drawn only when the pack has it; a line's own picture takes the battle report's
place while the line is said, and its sound bite plays while it is on show, after which the next line follows by
itself. `lines` given as an input are said in place of the pack's. With nothing to tell and no report, the screen draws nothing and goes straight on to the
results, which stand on the same view. Structure only; every value is a token.
-->

<template>
    <CampaignStage>
        <div v-if="said || report" class="debrief">
            <div class="band top" aria-hidden="true"></div>
            <div class="band bottom" aria-hidden="true"></div>

            <!-- A click anywhere is "next line". -->
            <button class="next" type="button" :aria-label="t('lobby.campaignFlow.nextLine')" @click="nextLine"></button>

            <UiTitlePlate :small="t('lobby.campaignFlow.debriefKicker')" :large="mission?.title ?? ''" />

            <Transition name="leader">
                <svg v-if="report && leader" class="leader" aria-hidden="true">
                    <line v-bind="leader" />
                </svg>
            </Transition>

            <ConversationControls
                ref="controls"
                :lines="heard"
                :skip-label="t('lobby.campaignFlow.skipToResults')"
                @next="nextLine"
                @skip="campaignFlowLogic.results()"
            />

            <UiSpeaker v-if="said" v-bind="said">
                <template v-if="spoken?.portraitUrl" #portrait>
                    <img class="face" :src="spoken.portraitUrl" alt="" />
                </template>
            </UiSpeaker>

            <UiPictureBlock
                v-if="report"
                ref="reportBlock"
                class="report"
                :style="report.pictureUrl ? { '--_picture': `url(${JSON.stringify(report.pictureUrl)})` } : undefined"
                :heading="t('lobby.campaignFlow.battleReport')"
                :label="report.caption"
            />
        </div>
    </CampaignStage>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, type ComponentPublicInstance } from "vue";
import CampaignStage from "@renderer/components/campaign/CampaignStage.vue";
import ConversationControls from "@renderer/components/campaign/ConversationControls.vue";
import { useLeader } from "@renderer/components/campaign/leader";
import { missionContentOf } from "@renderer/components/campaign/mission-content";
import { useSpokenLines, type SpokenLine } from "@renderer/components/campaign/spoken-lines";
import UiPictureBlock from "@renderer/components/ui/UiPictureBlock.vue";
import UiSpeaker from "@renderer/components/ui/UiSpeaker.vue";
import UiTitlePlate from "@renderer/components/ui/UiTitlePlate.vue";
import { useMissionPresentation } from "@renderer/composables/useMissionPresentation";
import { useSoundBite } from "@renderer/composables/useSoundBite";
import { useTypedI18n } from "@renderer/i18n";
import { campaignFlowLogic, onShow } from "@renderer/logic/campaign-flow";
import { scene } from "@renderer/logic/scene";

// A conversation to say in place of the one the pack has for the mission.
const props = defineProps<{ lines?: SpokenLine[] }>();

const { t, locale } = useTypedI18n();

const mission = computed(() => onShow.value && missionContentOf(onShow.value, locale.value));

// What the pack adds for the mission's debrief, if anything.
const presentation = useMissionPresentation();
const debrief = computed(() => presentation.value?.debrief);

const conversation = useSpokenLines(() => props.lines ?? debrief.value?.lines);
const { said, spoken, heard } = conversation;
// The line's sound bite plays while the line is on show, and stops with it. Heard to its end, the next line
// follows, once the log is closed if it is open.
const controls = ref<InstanceType<typeof ConversationControls>>();
useSoundBite(
    () => spoken.value?.soundUrl,
    () => conversation.at.value,
    () => conversation.nextUnlessLast(),
    () => controls.value?.logOpen
);

// The picture at the bottom left: the one that goes with the line being said, or else the pack's battle report
// with its caption. None when there is neither.
const report = computed(() => {
    if (spoken.value?.pictureUrl) return { pictureUrl: spoken.value.pictureUrl, caption: undefined };
    const { pictureUrl, caption } = debrief.value?.battleReport ?? {};
    return pictureUrl || caption ? { pictureUrl, caption } : undefined;
});

// Past the last line, and with no lines at all, the results.
function nextLine() {
    if (!conversation.next()) campaignFlowLogic.results();
}

// Nothing to tell and nothing to show: on to the results.
onMounted(() => {
    if (!said.value && !report.value) campaignFlowLogic.results();
});

const reportBlock = ref<ComponentPublicInstance>();
const leader = useLeader(() => scene.mark, reportBlock);
</script>

<style lang="scss" scoped>
.debrief {
    position: absolute;
    inset: 0;
    pointer-events: none;
}

// The bands run along the window's own edges, from side to side, wherever the frame sits inside it.
.band {
    position: absolute;
    left: var(--pin-left);
    right: var(--pin-left);
    &.top {
        top: var(--pin-top);
        height: var(--campaign-band-top-height);
        background: var(--campaign-band-top);
    }
    &.bottom {
        bottom: var(--pin-top);
        height: var(--campaign-band-bottom-height);
        background: var(--campaign-band-bottom);
    }
}

.next {
    position: absolute;
    // The whole window, not only the frame.
    inset: var(--pin-top) var(--pin-left);
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    pointer-events: auto;
}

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

.debrief > .report {
    position: absolute;
    left: var(--briefing-intel-left);
    top: var(--briefing-intel-top);
    width: var(--briefing-intel-width);
    height: var(--briefing-intel-height);
}

.report :deep(.picture) {
    background-image: var(--_picture);
    background-size: cover;
    background-position: center;
}
</style>
