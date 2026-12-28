<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The necklace of the campaign on show, along the bottom of the overview and the briefing. It stands apart from their
screens, which are not drawn over a trip's faster-than-light, and stays up through the whole trip: it says where the
player is going until there is a planet to say it. The mark is on that pearl from the start, with the
trip's faster-than-light seen as a portal in its ring. Its pearls answer all the while: asked for another mission in
flight, the camera changes course for it.
-->

<template>
    <CampaignStage class="campaign-necklace">
        <UiNecklace
            class="necklace"
            :pearls="pearls"
            :next="nextEntry?.number ?? 0"
            :shown="onShow?.number ?? 0"
            :mark="mark"
            :glow="glow"
            :rush="same(scene.to, placement) ? scene.rush : 0"
            @select="select"
        />
    </CampaignStage>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import CampaignStage from "@renderer/components/campaign/CampaignStage.vue";
import { GLOW_TEXTURE, MARK_TEXTURE, pearlSelect, usePearls } from "@renderer/components/campaign/pearls";
import UiNecklace from "@renderer/components/ui/UiNecklace.vue";
import { brandingLogic } from "@renderer/logic/branding";
import { campaignFlowLogic, nextEntry, onShow, placement } from "@renderer/logic/campaign-flow";
import { same, scene } from "@renderer/logic/scene";

const pearls = usePearls();
const mark = computed(() => brandingLogic.texture(MARK_TEXTURE));
const glow = computed(() => brandingLogic.texture(GLOW_TEXTURE));
const select = pearlSelect((id) => campaignFlowLogic.showMission(id));
</script>

<style lang="scss" scoped>
// Over the screen, and only the necklace itself takes clicks.
.campaign-necklace {
    pointer-events: none;
}

// Along the window's bottom edge.
.necklace {
    translate: 0 var(--pin-bottom);
}
</style>
