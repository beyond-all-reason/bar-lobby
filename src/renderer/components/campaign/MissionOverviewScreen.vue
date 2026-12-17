<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The mission overview: the mission's site ringed on the planet with its name, a short panel at the top right that sets
the scene, the necklace along the bottom, and START BRIEFING. The panel says which mission of the campaign this is,
and under that the mission's description when it has one. For the mission left part-way: REPLAY BRIEFING, CONTINUE
MISSION and RESTART MISSION, or why it can't be continued in place of CONTINUE MISSION. For a mission already won: REPLAY BRIEFING. Structure only; every value is a token.
-->

<template>
    <CampaignStage>
        <CampaignFrame
            :small="campaignTitle"
            :large="mission?.title ?? ''"
            :leave-label="t('lobby.campaignFlow.leaveCampaign')"
            @leave="campaignFlowLogic.toSelect()"
        >
            <div class="site">
                <UiSiteMarker :at="{ x: 0, y: 0 }" :label="marker" />
            </div>

            <UiPanel v-if="mission" class="scene" :class="{ 'is-above-warning': warning }" type="panel">
                <span class="kicker">{{ kicker }}</span>
                <p v-if="mission.description" class="text">{{ mission.description }}</p>
            </UiPanel>

            <template v-if="warning || continuable" #above>
                <p v-if="warning" class="warning">{{ warning }}</p>
                <UiButton v-if="continuable" type="neutral" size="small" :disabled="launching" @click="campaignFlowLogic.briefing()">{{
                    t("lobby.campaignFlow.replayBriefing")
                }}</UiButton>
            </template>
            <template #action>
                <UiTenebriumButton v-if="continuable" :disabled="launching || !!unplayable" @click="continueMission">{{
                    t("lobby.campaignFlow.continueMission")
                }}</UiTenebriumButton>
                <UiTenebriumButton v-else @click="campaignFlowLogic.briefing()">
                    {{ isNext ? t("lobby.campaignFlow.startBriefing") : t("lobby.campaignFlow.replayBriefing") }}
                </UiTenebriumButton>
            </template>
            <template v-if="suspendedHere" #below>
                <UiButton type="neutral" size="small" :disabled="launching" @click="campaignFlowLogic.start()">{{
                    t("lobby.campaignFlow.restartMission")
                }}</UiButton>
            </template>
        </CampaignFrame>
    </CampaignStage>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from "vue";
import CampaignFrame from "@renderer/components/campaign/CampaignFrame.vue";
import CampaignStage from "@renderer/components/campaign/CampaignStage.vue";
import { missionContentOf } from "@renderer/components/campaign/mission-content";
import UiButton from "@renderer/components/ui/UiButton.vue";
import UiPanel from "@renderer/components/ui/UiPanel.vue";
import UiSiteMarker from "@renderer/components/ui/UiSiteMarker.vue";
import UiTenebriumButton from "@renderer/components/ui/UiTenebriumButton.vue";
import { useContentText } from "@renderer/composables/useContentText";
import { type TranslationKey, useTypedI18n } from "@renderer/i18n";
import { campaignFlowLogic, nextEntry, onShow, unplayableOf } from "@renderer/logic/campaign-flow";
import { singleplayerLogic } from "@renderer/logic/singleplayer";
import { settingsStore } from "@renderer/store/settings.store";
import type { SingleplayerCampaign } from "@shared/content/singleplayer";

const props = defineProps<{ campaign: SingleplayerCampaign }>();

const { t, locale } = useTypedI18n();
const text = useContentText();

const isNext = computed(() => onShow.value?.id === nextEntry.value?.id && !onShow.value?.completed);
const campaignTitle = computed(() => text(props.campaign.config.titleKey, props.campaign.language));
// What the mission's own content has to show, in the lobby's language.
const mission = computed(() => onShow.value && missionContentOf(onShow.value, locale.value));
// The site's label is numbered from the second mission on.
const marker = computed(() => {
    const n = onShow.value?.number ?? 0;
    const name = mission.value?.title ?? "";
    return n > 1 ? t("lobby.campaignFlow.siteLabel", { number: String(n), name }) : name;
});
const kicker = computed(() => {
    const n = onShow.value?.number ?? 0;
    const number = String(n).padStart(2, "0");
    if (!isNext.value) return t("lobby.campaignFlow.playedDeployment", { number });
    return n === 1 ? t("lobby.campaignFlow.firstDeployment", { number }) : t("lobby.campaignFlow.nextDeployment", { number });
});

// A campaign keeps one mission left part-way. Continuing it is offered on that mission.
const suspendedHere = computed(() => {
    const suspended = singleplayerLogic.suspendedOf("campaign", props.campaign);
    return suspended?.missionId === onShow.value?.id ? suspended : undefined;
});
const continuable = computed(() => !!suspendedHere.value && !suspendedHere.value.unusable);

const unplayable = computed(() => {
    const reason = unplayableOf(onShow.value?.id);
    return reason && !settingsStore.devMode ? t(reason.key, reason.params) : undefined;
});

const launching = ref(false);
const launchError = ref<TranslationKey>();

async function continueMission() {
    const missionId = onShow.value?.id;
    launching.value = true;
    launchError.value = undefined;
    try {
        const error = await singleplayerLogic.continueMission("campaign", props.campaign);
        // The player may have put another mission on show meanwhile.
        if (onShow.value?.id === missionId) launchError.value = error;
    } finally {
        launching.value = false;
    }
}
watch(
    () => onShow.value?.id,
    () => (launchError.value = undefined)
);

// Why the mission can't be continued, or wasn't. A saved game found unusable says more than the launch it failed.
const warning = computed(() => {
    const unusable = suspendedHere.value?.unusable;
    if (unusable) return t(singleplayerLogic.suspendedUnusableText(unusable));
    if (launchError.value) return t(launchError.value);
    return continuable.value ? unplayable.value : undefined;
});
</script>

<style lang="scss" scoped>
// The client's scene has no camera to say where the site lands on screen, so the site is placed by token.
.site {
    position: absolute;
    left: var(--overview-site-left);
    top: var(--overview-site-top);
    width: 0;
    height: 0;
}

// Written with the parent in front so the placing wins over the panel's own position.
.campaign-frame > .scene {
    position: absolute;
    right: var(--overview-panel-right);
    top: var(--overview-panel-top);
    // Under the top bar at the window's right, where the buttons below it stand.
    translate: var(--pin-right) var(--pin-top);
    width: var(--overview-panel-width);
    box-sizing: border-box;
    font-family: var(--overview-font);
    pointer-events: auto;
}

.kicker {
    display: block;
    font-size: var(--overview-kicker-size);
    font-weight: var(--overview-kicker-weight);
    letter-spacing: var(--overview-kicker-tracking);
    color: var(--overview-kicker);
    text-transform: var(--overview-kicker-case);
}

// The panel grows with the description down to the buttons under it and no further: a longer one scrolls inside.
// Above the paragraph are the panel's top, its padding and the kicker's line; below it the panel's padding and the
// action column at its tallest, four rows, or five with a warning.
.text {
    --_above: calc(var(--overview-panel-top) + var(--panel-pad-y) + var(--overview-text-line) + var(--overview-panel-gap));
    --_below: calc(
        var(--panel-pad-y) + var(--campaign-actions-bottom) + var(--_rows, 4) *
            (var(--campaign-action-height) + var(--campaign-actions-gap))
    );

    max-height: calc(var(--stage-height) - var(--_above) - var(--_below));
    margin: var(--overview-panel-gap) 0 0;
    overflow-y: auto;
    font-size: var(--overview-text-size);
    line-height: var(--overview-text-line);
    color: var(--overview-text);
    // The content's own line breaks are kept, and a word longer than the panel is broken.
    white-space: pre-line;
    overflow-wrap: anywhere;
}

.scene.is-above-warning {
    --_rows: 5;
}

.warning {
    margin: 0;
    font-family: var(--overview-font);
    font-size: var(--briefing-text-size);
    color: var(--campaign-warning);
}
</style>
