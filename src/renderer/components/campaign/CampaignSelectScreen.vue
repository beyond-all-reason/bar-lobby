<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Campaign select: the tutorial at the top centre, then each campaign the install has, side by side, with its art,
title, pitch, progress and a button to start or continue it. A campaign that cannot be played says why. An edition
without official content has no campaigns to choose from, and says the campaign is coming to Steam. Structure only;
every value is a token.
-->

<template>
    <div class="campaign-select">
        <header v-show="official && !offerTutorial && !offerLeaving" class="heading">
            <div class="kicker">{{ t("lobby.campaignFlow.selectKicker") }}</div>
            <h1 class="title">{{ t("lobby.campaignFlow.selectTitle") }}</h1>
            <button v-if="tutorialRoot" class="tutorial-again" type="button" @click="tutorialAgain">
                {{ t("lobby.campaignFlow.tutorialKicker") }}
            </button>
        </header>

        <!-- The line the tutorial offer travels down. An edition without official content has no offer to travel it. -->
        <div v-if="official" class="rail"></div>
        <Transition name="rail" @after-leave="afterOfferLeft">
            <TutorialModal v-if="offerTutorial && !starting" key="tutorial" class="offer" @start="startTutorial" @skip="skipTutorial" />
        </Transition>
        <!-- An ordinary dialog over the screen, not a plate on the line. -->
        <SteamOfferModal v-if="!official" @leave="router.push('/play/menu')" />

        <p v-if="loadError" class="note">{{ t(loadError) }}</p>
        <p v-if="savesLoadError" class="note">{{ t(savesLoadError) }}</p>
        <div v-if="campaignsShown" class="campaigns">
            <section
                v-for="(campaign, index) in campaigns"
                :style="{ '--slide-from': index % 2 ? 1 : -1, '--slide-order': index }"
                :key="`${campaign.source}:${campaign.rootId}:${campaign.id}`"
                class="campaign"
                :class="{ unplayable: !!singleplayerLogic.campaignUnplayable(campaign) }"
            >
                <div
                    class="art"
                    :style="campaign.backgroundImageUrl ? { backgroundImage: `url(&quot;${campaign.backgroundImageUrl}&quot;)` } : {}"
                >
                    <img v-if="campaign.logoUrl" :src="campaign.logoUrl" alt="" />
                </div>
                <h2 class="name">{{ text(campaign.config.titleKey, campaign.language) }}</h2>
                <p class="pitch">{{ text(campaign.config.descriptionKey, campaign.language) }}</p>
                <p v-if="warning(campaign)" class="status warning">{{ warning(campaign) }}</p>
                <p v-else-if="isUnderWay(campaign)" class="status">
                    {{ t("lobby.campaignFlow.nextMission", { mission: nextTitle(campaign) }) }}
                </p>
                <p v-else-if="singleplayerLogic.campaignCompleted(campaign)" class="status">
                    {{ t("lobby.campaignFlow.campaignComplete") }}
                </p>
                <UiTenebriumButton @click="openCampaign(campaign)">
                    {{ started(campaign) ? t("lobby.campaignFlow.continueCampaign") : t("lobby.campaignFlow.startCampaign") }}
                </UiTenebriumButton>
            </section>
        </div>
        <StartOverModal
            :item="startingOver"
            @started-over="startingOver && campaignFlowLogic.open(startingOver)"
            @close="startingOver = undefined"
        />

        <button class="main-menu" type="button" @click="router.push('/play/menu')">{{ t("lobby.campaignFlow.mainMenu") }}</button>
    </div>
</template>

<script lang="ts" setup>
import { computed, ref } from "vue";
import StartOverModal from "@renderer/components/campaign/StartOverModal.vue";
import SteamOfferModal from "@renderer/components/campaign/SteamOfferModal.vue";
import TutorialModal from "@renderer/components/campaign/TutorialModal.vue";
import { useRouter } from "vue-router";
import UiTenebriumButton from "@renderer/components/ui/UiTenebriumButton.vue";
import { useContentText } from "@renderer/composables/useContentText";
import { useTypedI18n } from "@renderer/i18n";
import { campaignFlow, campaignFlowLogic, campaigns as flowCampaigns, isUnderWay, openingEntry } from "@renderer/logic/campaign-flow";
import { editionLogic } from "@renderer/logic/edition";
import { singleplayerLogic } from "@renderer/logic/singleplayer";
import { singleplayerStore } from "@renderer/store/singleplayer.store";
import type { SingleplayerCampaign } from "@shared/content/singleplayer";

const { t } = useTypedI18n();
const text = useContentText();
const router = useRouter();
const loadError = computed(() => singleplayerLogic.loadErrorOf());
const savesLoadError = computed(() => singleplayerLogic.savesLoadErrorOf());

// The campaigns, and the tutorial that is part of them, are official content. An edition without it shows neither:
// the Steam announcement stands where the tutorial offer would.
const official = editionLogic.officialContent;

// The official campaigns, in the order the content lists them. The player's own campaigns are not part of this flow.
const campaigns = flowCampaigns;
const tutorialRoot = computed(() => singleplayerStore.content?.tutorials[0]);
const tutorialCompleted = computed(
    () => !!tutorialRoot.value && singleplayerLogic.tutorialsCompleted(tutorialRoot.value.source, tutorialRoot.value.rootId)
);

// A player who has not finished the tutorial is offered it first, until they skip it. While it is offered, the
// campaigns are not shown: the attention is on the offer. They come in once it has gone.
const offerTutorial = computed(() => official.value && !!tutorialRoot.value && !campaignFlow.tutorialSkipped && !tutorialCompleted.value);
// After a skip, the campaigns wait until the offer has finished leaving.
// Either way the offer leaves down the line first: on a skip the campaigns come in, on a start the tutorial opens.
const offerLeaving = ref(false);
const starting = ref(false);
const campaignsShown = computed(() => official.value && !offerTutorial.value && !offerLeaving.value && !starting.value);
function skipTutorial() {
    offerLeaving.value = true;
    campaignFlow.tutorialSkipped = true;
}
function startTutorial() {
    starting.value = true;
    offerLeaving.value = true;
}
function afterOfferLeft() {
    offerLeaving.value = false;
    if (starting.value) openTutorial();
}
function openTutorial() {
    if (tutorialRoot.value) campaignFlowLogic.openTutorial(tutorialRoot.value.source, tutorialRoot.value.rootId);
}
// A completed tutorial is not offered again, so it opens at once.
function tutorialAgain() {
    if (tutorialCompleted.value) openTutorial();
    else campaignFlow.tutorialSkipped = false;
}

const started = (campaign: SingleplayerCampaign) => isUnderWay(campaign) || singleplayerLogic.campaignCompleted(campaign);
const nextTitle = (campaign: SingleplayerCampaign) => {
    const next = openingEntry(campaign);
    return next ? text(next.titleKey, ...next.language) : "";
};

// The campaign the player is asked to start over, as it can't be played with the save it has.
const startingOver = ref<SingleplayerCampaign>();
async function openCampaign(campaign: SingleplayerCampaign) {
    // Read again first, so a save that can be read by now isn't offered to be deleted.
    if (singleplayerLogic.saveUnusable("campaign", campaign)) await singleplayerLogic.loadSaves();
    if (singleplayerLogic.campaignSaveProblem(campaign)) startingOver.value = campaign;
    else campaignFlowLogic.open(campaign);
}

const warning = (campaign: SingleplayerCampaign) => {
    const saveProblem = singleplayerLogic.campaignSaveProblem(campaign);
    if (saveProblem) return t(saveProblem);
    const reason = singleplayerLogic.campaignUnplayable(campaign);
    if (!reason) return undefined;
    const { key, params } = singleplayerLogic.unplayableText(reason);
    return t(key, params);
};
</script>

<style lang="scss" scoped>
.campaign-select {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: var(--campaign-select-top) var(--campaign-edge-x) var(--campaign-edge-y);
    background: var(--campaign-select-scrim);
}

.heading {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
}

// After a skip, the way back to the tutorial offer: small, under the heading.
.tutorial-again {
    margin-top: var(--campaign-select-gap);
    padding: 0;
    border: 0;
    background: none;
    font-family: var(--campaign-kicker-font);
    font-size: var(--campaign-kicker-size);
    letter-spacing: var(--campaign-kicker-tracking);
    text-transform: uppercase;
    color: var(--campaign-kicker);
    cursor: pointer;
    &:hover {
        color: var(--campaign-accent);
    }
}

.kicker {
    font-family: var(--campaign-kicker-font);
    font-size: var(--campaign-kicker-size);
    letter-spacing: var(--campaign-kicker-tracking);
    text-transform: uppercase;
    color: var(--campaign-kicker);
}

.title {
    margin: 0;
    font-family: var(--campaign-title-font);
    font-size: var(--campaign-select-title-size);
    font-weight: var(--campaign-title-weight);
    color: var(--campaign-title);
}

// The dividing line, slanted, through the middle of the screen.
.rail {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    width: var(--tutorial-rail-width);
    background: var(--tutorial-rail);
    transform: rotate(var(--tutorial-rail-angle));
    pointer-events: none;
}

.offer {
    position: absolute;
    z-index: 1;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
}

// Down the rail from above the screen, and out of the bottom along it, quicker.
.rail-enter-active {
    transition: transform var(--tutorial-rail-in) ease-out;
}
.rail-leave-active {
    transition: transform var(--tutorial-rail-out) ease-in;
}
.rail-enter-from {
    transform: translate(calc(-50% + tan(var(--tutorial-rail-angle)) * 100vh), calc(-50% - 100vh));
}
.rail-leave-to {
    transform: translate(calc(-50% - tan(var(--tutorial-rail-angle)) * 100vh), calc(-50% + 100vh));
}

.campaigns {
    flex: 1;
    // Clear of the main menu button below.
    padding-bottom: var(--campaign-action-height);
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    align-self: stretch;
    gap: var(--campaign-select-gap);
}

// The campaigns come in from their own side, one after another.
.campaign {
    animation: campaign-in var(--campaign-slide-in) ease-out both;
    animation-delay: calc(var(--slide-order) * var(--campaign-slide-stagger));
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--campaign-select-gap);
    max-width: var(--campaign-select-block-width);
    &:nth-child(even) {
        align-items: flex-end;
        text-align: right;
    }
    &.unplayable .name,
    &.unplayable .pitch {
        color: var(--campaign-muted);
    }
}

.art {
    display: grid;
    place-items: center;
    width: var(--campaign-select-art-width);
    aspect-ratio: var(--campaign-select-art-ratio);
    border: var(--campaign-button-edge-width) dashed var(--campaign-panel-edge);
    background-size: cover;
    background-position: center;
    img {
        max-width: 60%;
        max-height: 60%;
    }
}

.name {
    margin: 0;
    font-family: var(--campaign-title-font);
    font-size: var(--campaign-name-size);
    color: var(--campaign-title);
}

.pitch {
    margin: 0;
    font-size: var(--campaign-body-size);
    color: var(--campaign-body);
}

.status {
    margin: 0;
    font-size: var(--campaign-small-size);
    color: var(--campaign-kicker);
    &.warning {
        // Long reasons (every missing engine and game) are cut to a few lines; the briefing says it in full.
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: var(--campaign-warning-lines);
        line-clamp: var(--campaign-warning-lines);
        overflow: hidden;
        color: var(--campaign-warning);
    }
}

@keyframes campaign-in {
    from {
        opacity: 0;
        transform: translateX(calc(var(--slide-from) * var(--campaign-slide-distance)));
    }
}

.note {
    color: var(--campaign-warning);
}

.main-menu {
    position: absolute;
    left: var(--campaign-edge-x);
    bottom: var(--campaign-edge-y);
    padding: var(--campaign-button-pad-y) var(--campaign-button-pad-x);
    border: var(--campaign-button-edge-width) solid var(--campaign-button-edge);
    background: var(--campaign-button-fill);
    color: var(--campaign-button-label);
    font-family: var(--campaign-button-font);
    font-size: var(--campaign-button-size);
    letter-spacing: var(--campaign-kicker-tracking);
    text-transform: uppercase;
    cursor: pointer;
}
</style>
