<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<route lang="json5">
{ meta: { title: "Campaign", order: 2, devOnly: false, scene: "campaign", hideBottomBar: true, transition: { name: "fade" } } }
</route>

<!--
The campaign: one route, its steps held as state by the campaign flow and written in the route's query, so the
address says where the player is. Each step places the scene, and its screen is drawn as soon as the scene is headed
there: it does not wait for the camera, which carries on behind the screen and is re-aimed by whatever the player
does next. Only faster-than-light keeps a screen back. On a trip to another planet the screen left goes at once,
nothing is drawn until the trip is out of faster-than-light, and the new screen comes in while the camera settles
in. A move on one planet (to the briefing, onto the start shot, along the necklace) has none, so its screen is up
from the moment the camera sets off. Leaving for campaign select is not kept back either, faster-than-light or not:
campaign select is up at once and the camera comes home behind it. With still pictures every trip arrives at once,
so nothing changes there. The necklace is the one part that is not kept back: it stays up through a trip.

A screen is mounted when it is first drawn and stays as the camera arrives, so its entrance plays once.

Every player can open it, in every edition and without dev mode. An edition without official content has the premium
screen in campaign select's place.
-->
<template>
    <div class="campaign">
        <template v-if="drawn">
            <PremiumScreen v-if="selecting && !official" />
            <CampaignSelectScreen v-else-if="selecting" />
            <TutorialPlanetScreen v-else-if="campaignFlow.step === 'hub'" />
            <MissionOverviewScreen v-else-if="campaignFlow.step === 'overview' && campaign" :campaign="campaign" />
            <BriefingScreen v-else-if="campaignFlow.step === 'briefing'" />
            <StartMissionScreen v-else-if="campaignFlow.step === 'start'" />
            <DebriefScreen v-else-if="campaignFlow.step === 'debrief'" />
            <ResultsScreen v-else-if="campaignFlow.step === 'results'" :result="result" />
        </template>
        <Transition name="fade">
            <CampaignNecklace v-if="withNecklace" />
        </Transition>
        <DiscardSavedGameModal />
    </div>
</template>

<script lang="ts" setup>
import { computed, onActivated, onMounted, watch } from "vue";
import CampaignNecklace from "@renderer/components/campaign/CampaignNecklace.vue";
import BriefingScreen from "@renderer/components/campaign/BriefingScreen.vue";
import CampaignSelectScreen from "@renderer/components/campaign/CampaignSelectScreen.vue";
import DebriefScreen from "@renderer/components/campaign/DebriefScreen.vue";
import DiscardSavedGameModal from "@renderer/components/campaign/DiscardSavedGameModal.vue";
import MissionOverviewScreen from "@renderer/components/campaign/MissionOverviewScreen.vue";
import ResultsScreen from "@renderer/components/campaign/ResultsScreen.vue";
import StartMissionScreen from "@renderer/components/campaign/StartMissionScreen.vue";
import TutorialPlanetScreen from "@renderer/components/campaign/TutorialPlanetScreen.vue";
import PremiumScreen from "@renderer/components/premium/PremiumScreen.vue";
import { campaignFlow, currentCampaign, onTutorial, placement } from "@renderer/logic/campaign-flow";
import { useCampaignRoute } from "@renderer/composables/useCampaignRoute";
import { editionLogic } from "@renderer/logic/edition";
import { interfaceShown, show } from "@renderer/logic/scene";
import { singleplayerLogic } from "@renderer/logic/singleplayer";

const campaign = currentCampaign;
const official = editionLogic.officialContent;
const selecting = computed(() => campaignFlow.step === "select" || (!campaign.value && !onTutorial.value));

useCampaignRoute();

// What the game reported of the mission just played, for the results. Nothing when it was not read back.
const result = computed(() => (campaignFlow.missionTimeMs === undefined ? undefined : { durationMs: campaignFlow.missionTimeMs }));

// The step's screen is drawn while the scene is where the step stands or on its way there, and faster-than-light is
// not keeping it back.
const drawn = computed(() => interfaceShown(placement.value));
const withNecklace = computed(() => campaignFlow.step === "briefing" || (campaignFlow.step === "overview" && !!campaign.value));

function place() {
    show(placement.value);
}
watch(placement, place);
onActivated(() => {
    place();
    singleplayerLogic.loadWhatFailed();
});
onMounted(() => {
    place();
    singleplayerLogic.loadContent();
});
</script>

<style lang="scss" scoped>
.campaign {
    position: fixed;
    inset: 0;
}
</style>
