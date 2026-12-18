<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Development only: two lines at the top of the window saying which client this is right now. First what it is made
of: the edition, whether official content is shown, branded or unbranded, the save profile, what singleplayer content
is loaded, and the selected engine and game. Then where it is: the route, and on the campaign's route the step, track
and mission of its flow, which the route does not carry. It takes no clicks.
-->

<template>
    <div v-if="infosStore.isInitialized" class="dev-flags">
        <div class="line">
            <span>{{ t("lobby.components.misc.devFlags.edition", { edition: infosStore.edition }) }}</span>
            <span>{{ t(officialContentKey) }}</span>
            <span>{{ t(brandingKey) }}</span>
            <span v-if="content">{{
                t("lobby.components.misc.devFlags.content", {
                    campaigns: content.campaigns.length,
                    scenarios: content.scenarios.length,
                    tutorials: content.tutorials.length,
                })
            }}</span>
            <span v-else>{{ t("lobby.components.misc.devFlags.contentNotLoaded") }}</span>
            <span>{{ t("lobby.components.misc.devFlags.engine", { engine: enginesStore.selectedEngineVersion?.id ?? none }) }}</span>
            <span>{{ t("lobby.components.misc.devFlags.game", { game: gameStore.selectedGameVersion?.gameVersion ?? none }) }}</span>
        </div>
        <div class="line">
            <span>{{ t("lobby.components.misc.devFlags.route", { route: route.fullPath }) }}</span>
            <template v-if="onCampaign">
                <span>{{ t("lobby.components.misc.devFlags.step", { step: campaignFlow.step }) }}</span>
                <span>{{ t("lobby.components.misc.devFlags.track", { track }) }}</span>
                <span>{{ t("lobby.components.misc.devFlags.mission", { mission: campaignFlow.missionId ?? none }) }}</span>
            </template>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import { useRouter } from "vue-router";
import { useTypedI18n } from "@renderer/i18n";
import type { TranslationKey } from "@renderer/i18n";
import { brandingLogic } from "@renderer/logic/branding";
import { campaignFlow } from "@renderer/logic/campaign-flow";
import { editionLogic } from "@renderer/logic/edition";
import { enginesStore } from "@renderer/store/engine.store";
import { gameStore } from "@renderer/store/game.store";
import { infosStore } from "@renderer/store/infos.store";
import { singleplayerStore } from "@renderer/store/singleplayer.store";

const { t } = useTypedI18n();
const route = useRouter().currentRoute;
const none = computed(() => t("lobby.components.misc.devFlags.none"));
const content = computed(() => singleplayerStore.content);

const officialContentKey = computed<TranslationKey>(() => {
    if (!infosStore.features.officialContent) return "lobby.components.misc.devFlags.officialContentNone";
    return editionLogic.officialContent.value
        ? "lobby.components.misc.devFlags.officialContentOn"
        : "lobby.components.misc.devFlags.officialContentOff";
});

const brandingKey = computed<TranslationKey>(() => {
    if (brandingLogic.isBranded.value) return "lobby.components.misc.devFlags.branded";
    return brandingLogic.packInstalled.value ? "lobby.components.misc.devFlags.unbranded" : "lobby.components.misc.devFlags.noPack";
});

// The campaign's steps are held as state on one route, so they are shown beside it.
const onCampaign = computed(() => route.value.path === "/play/campaign");
const track = computed(() => {
    if (campaignFlow.tutorial) return `tutorial:${campaignFlow.tutorial.rootId}`;
    return campaignFlow.campaign?.id ?? none.value;
});
</script>

<style lang="scss" scoped>
.dev-flags {
    position: fixed;
    top: 0;
    left: 50%;
    transform: translateX(-50%);
    // Over every screen, the campaign's included.
    z-index: 20;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-xs);
    padding: var(--space-xs) var(--space-md);
    border: 1px solid var(--line-strong);
    border-top: 0;
    background: var(--bg);
    font-size: var(--font-size-12);
    color: var(--text-secondary);
    white-space: nowrap;
    pointer-events: none;
}

.line {
    display: flex;
    gap: var(--space-md);
}
</style>
