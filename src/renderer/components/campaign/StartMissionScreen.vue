<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Start mission: every part of the screen is gone and the view blurs while the mission launches; then a card comes in
that names the mission. When the game cannot start, the card says why. Once the game has closed the flow moves on by
itself: to the mission's result when it was won or lost, and otherwise back to where the mission is played from.
The launch itself is the flow's, so this screen can be left and come back to while the game runs, which the card then
says in place of that the mission is loading.
Nothing here reports a result: the game does, and in development the debug sidebar can. Structure only; every value
is a token.

Over the planet camera the screen is up from the moment the camera sets off: the blur and dimming follow how far it
has pushed in (scene.approach), and the card is there from the start, however long the push-in takes: that the
mission is loading does not wait for the camera, nor does why it could not start, which is when the card has the
way back. Over still pictures the blur and the card are timed instead.
-->

<template>
    <CampaignStage>
        <div class="start-mission" :class="{ followed }" :style="followed ? { '--start-approach': scene.approach } : undefined">
            <div class="blur" aria-hidden="true"></div>

            <UiPanel class="card" type="deep">
                <h1 class="title">
                    {{ campaignFlow.launched ? t("lobby.campaignFlow.missionInProgress") : t("lobby.campaignFlow.loadingMission") }}
                </h1>
                <p class="text">{{ missionTitle }}</p>
                <template v-if="campaignFlow.launchFailure">
                    <p class="text warning">{{ t(campaignFlow.launchFailure) }}</p>
                    <div class="buttons">
                        <UiButton type="neutral" size="small" @click="campaignFlowLogic.back()">{{
                            t("lobby.campaignFlow.back")
                        }}</UiButton>
                    </div>
                </template>
            </UiPanel>
        </div>
    </CampaignStage>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import CampaignStage from "@renderer/components/campaign/CampaignStage.vue";
import UiButton from "@renderer/components/ui/UiButton.vue";
import UiPanel from "@renderer/components/ui/UiPanel.vue";
import { useContentText } from "@renderer/composables/useContentText";
import { useTypedI18n } from "@renderer/i18n";
import { campaignFlow, campaignFlowLogic, onShow } from "@renderer/logic/campaign-flow";
import { scene, sceneHasCamera } from "@renderer/logic/scene";

const { t } = useTypedI18n();
const text = useContentText();
const missionTitle = computed(() => (onShow.value ? text(onShow.value.titleKey, ...onShow.value.language) : ""));
// The blur follows the camera's push-in, where there is a camera.
const followed = computed(() => sceneHasCamera());
</script>

<style lang="scss" scoped>
.start-mission {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: var(--overview-font);
    pointer-events: none;
}

// The view blurs as the camera would push in.
.blur {
    position: absolute;
    // The whole window, not only the frame.
    inset: var(--pin-top) var(--pin-left);
    background: var(--start-dim);
    backdrop-filter: blur(var(--start-blur-radius));
    animation: start-blur var(--start-blur-time) var(--motion-press-easing) backwards;
}

// Following the camera: as strong as the push-in is far along, with no timed animation.
.followed .blur {
    animation: none;
    opacity: var(--start-approach);
    backdrop-filter: blur(calc(var(--start-blur-radius) * var(--start-approach)));
}

// Over the camera the card does not wait out the timed blur: it comes with the screen.
.start-mission.followed > .card {
    animation-delay: 0s;
}

@keyframes start-blur {
    from {
        background: transparent;
        backdrop-filter: none;
    }
}

// Over still pictures the card comes once the timed blur is over.
.start-mission > .card {
    position: relative;
    width: var(--start-card-width);
    text-align: center;
    pointer-events: auto;
    animation: start-card var(--motion-press-duration) var(--motion-press-easing) var(--start-card-delay) backwards;
}

@keyframes start-card {
    from {
        opacity: 0;
    }
}

.title {
    margin: 0 0 var(--start-card-gap);
    font-family: var(--start-title-font);
    font-size: var(--start-title-size);
    font-weight: var(--start-title-weight);
    letter-spacing: var(--start-title-tracking);
    color: var(--start-title);
    text-transform: var(--start-title-case);
}

.text {
    margin: 0 0 var(--start-card-gap);
    font-size: var(--start-text-size);
    color: var(--start-text);
}

.warning {
    color: var(--campaign-warning);
}

.buttons {
    display: flex;
    justify-content: center;
    gap: var(--start-card-gap);
}

@media (prefers-reduced-motion: reduce) {
    .blur,
    .start-mission > .card {
        animation: none;
    }
}
</style>
