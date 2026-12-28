<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The tutorial's planet screen: the planet alone in the view, a callout for each mission reached with its number, name
and whether it is next or completed, and the necklace along the bottom. No title, no text, no panels; only the way
back out at the top left. Picking a mission, by its callout or its pearl, opens its briefing. With no camera to say
where each mission's site is, the callouts stand evenly across the middle of the view. Structure only; every value is
a token.
-->

<template>
    <CampaignStage>
        <div class="planet-hub">
            <UiSiteCallout
                v-for="(entry, index) in necklaceEntries"
                :key="entry.id"
                class="callout"
                :at="{ x: (index + 1) / (necklaceEntries.length + 1), y: 0.5 }"
                :number="entry.number"
                :name="text(entry.titleKey, ...entry.language)"
                :status="statusOf(entry)"
                :won="entry.completed"
                :locked="!entry.available"
                @pick="campaignFlowLogic.showMission(entry.id)"
            />

            <div class="leave">
                <UiButton type="neutral" size="small" @click="campaignFlowLogic.toSelect()">{{
                    t("lobby.campaignFlow.leaveTutorial")
                }}</UiButton>
                <UiKeyHint>{{ t("lobby.campaignFlow.keyEsc") }}</UiKeyHint>
            </div>

            <UiNecklace class="necklace" :pearls="pearls" :next="nextEntry?.number ?? 0" :shown="0" @select="select" />
        </div>
    </CampaignStage>
</template>

<script lang="ts" setup>
import CampaignStage from "@renderer/components/campaign/CampaignStage.vue";
import { pearlSelect, usePearls } from "@renderer/components/campaign/pearls";
import UiButton from "@renderer/components/ui/UiButton.vue";
import UiKeyHint from "@renderer/components/ui/UiKeyHint.vue";
import UiNecklace from "@renderer/components/ui/UiNecklace.vue";
import UiSiteCallout from "@renderer/components/ui/UiSiteCallout.vue";
import { useContentText } from "@renderer/composables/useContentText";
import { useScreenKeys } from "@renderer/composables/useScreenKeys";
import { useTypedI18n } from "@renderer/i18n";
import { campaignFlowLogic, necklaceEntries, nextEntry, type MissionEntry } from "@renderer/logic/campaign-flow";

const { t } = useTypedI18n();
const text = useContentText();
useScreenKeys({ Escape: () => campaignFlowLogic.toSelect() });

const pearls = usePearls();
const select = pearlSelect((id) => campaignFlowLogic.showMission(id));

function statusOf(entry: MissionEntry) {
    if (entry.completed) return t("lobby.campaignFlow.completed");
    return entry.id === nextEntry.value?.id ? t("lobby.campaignFlow.next") : "";
}
</script>

<style lang="scss" scoped>
.planet-hub {
    position: absolute;
    inset: 0;
    pointer-events: none;
}

.planet-hub > .callout,
.planet-hub > .necklace {
    pointer-events: auto;
}

// Along the window's bottom edge.
.planet-hub > .necklace {
    translate: 0 var(--pin-bottom);
}

.leave {
    position: absolute;
    left: var(--campaign-frame-leave-left);
    top: var(--campaign-frame-leave-top);
    display: flex;
    align-items: center;
    gap: var(--campaign-leave-gap);
    pointer-events: auto;
    // At the window's top left corner, as on a mission's screens.
    translate: var(--pin-left) var(--pin-top);
}
</style>
