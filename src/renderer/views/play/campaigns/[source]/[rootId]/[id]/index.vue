<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<route lang="json5">
{ props: true, meta: { title: "Campaign", hide: true, devOnly: true, transition: { name: "slide-left" } } }
</route>

<!--
One campaign's missions as cards, in the order the campaign lists them. Branches are not laid out as a
graph: content does not say which missions are alternatives to each other.
-->
<template>
    <div class="flex-col fullheight">
        <div class="view-title flex-row gap-md flex-center-items">
            <Button @click="router.push(campaign?.source === 'official' ? '/play/campaign' : '/play/customCampaigns')">
                {{ t("lobby.singleplayer.content.back") }}
            </Button>
            <img v-if="campaign?.logoUrl" :src="campaign.logoUrl" class="logo" alt="" />
            <h1>{{ campaign ? text(campaign.config.titleKey, campaign.language) : id }}</h1>
        </div>
        <Panel class="flex-grow">
            <p v-if="loadError">{{ t(loadError) }}</p>
            <p v-else-if="singleplayerStore.content && !campaign">{{ t("lobby.singleplayer.content.notFound") }}</p>
            <p v-if="savesLoadError">{{ t(savesLoadError) }}</p>
            <p v-if="saveError">{{ t(saveError) }}</p>
            <!-- Main refuses every result for a save it can't use, so none of the campaign is shown until it is dealt with. -->
            <div v-if="campaign && saveStatus !== 'compatible'" class="flex-col gap-md">
                <p v-if="saveStatus === 'older'">{{ t("lobby.singleplayer.content.saveFromOlderVersion") }}</p>
                <p v-else-if="saveStatus === 'newer'">{{ t("lobby.singleplayer.content.saveFromNewerVersion") }}</p>
                <p v-else>{{ t("lobby.singleplayer.content.campaignSaveUnusable") }}</p>
                <div class="flex-row gap-md">
                    <Button class="red" @click="singleplayerLogic.deleteSave('campaign', campaign)">{{
                        t("lobby.singleplayer.content.startOver")
                    }}</Button>
                </div>
            </div>
            <div v-else-if="campaign && state" class="scroll-container flex-col gap-md">
                <p>{{ text(campaign.config.descriptionKey, campaign.language) }}</p>
                <!-- One difficulty for the whole campaign: every mission is played at it. -->
                <div class="difficulty">
                    <DifficultySelect
                        :offered="singleplayerLogic.offeredDifficulties(campaign)"
                        :model-value="singleplayerLogic.campaignDifficulty(campaign)"
                        @update:model-value="(difficulty) => singleplayerLogic.setDifficulty('campaign', campaign!, difficulty)"
                    />
                </div>
                <div class="flex-row gap-md">
                    <Button @click="router.push(`/play/campaigns/${source}/${rootId}/${id}/credits`)">{{
                        t("lobby.singleplayer.content.showCredits")
                    }}</Button>
                    <Button v-if="settingsStore.devMode" @click="singleplayerLogic.deleteSave('campaign', campaign)">
                        {{ t("lobby.singleplayer.content.deleteSave") }}
                    </Button>
                    <span v-if="state.finished">{{ t("lobby.singleplayer.content.completed") }}</span>
                </div>
                <div v-if="settingsStore.devMode && Object.keys(variables).length > 0">
                    <h4>{{ t("lobby.singleplayer.content.variables") }}</h4>
                    <div v-for="(value, key) in variables" :key="key">{{ key }}: {{ JSON.stringify(value) }}</div>
                </div>
                <div class="cards">
                    <MissionCard
                        v-for="mission in campaign.missions"
                        :key="mission.id"
                        :title="text(mission.manifest.titleKey, mission.language, campaign.language)"
                        :description="text(mission.manifest.descriptionKey, mission.language, campaign.language)"
                        :image-url="mission.imageUrl"
                        :background-image-url="mission.backgroundImageUrl"
                        :status="missionStatus(campaign.config, state, mission.id)"
                        :unplayable="singleplayerLogic.missionUnplayable(campaign, mission)"
                        :launch="() => singleplayerLogic.launch('campaign', campaign!, mission.id)"
                        :versions="singleplayerLogic.chosenVersions('campaign', campaign, mission.id)"
                        @update:versions="(versions) => singleplayerLogic.chooseVersions('campaign', campaign!, mission.id, versions)"
                        :suspended="suspended?.missionId === mission.id ? suspended : undefined"
                        :discards-suspended="!!suspended"
                        :continue-launch="() => singleplayerLogic.continueMission('campaign', campaign!)"
                        :delete-suspended="() => singleplayerLogic.deleteSuspended('campaign', campaign!)"
                        @pass="singleplayerLogic.recordCampaignResult(campaign, mission.id, 'victory')"
                        @fail="singleplayerLogic.recordCampaignResult(campaign, mission.id, 'failure')"
                    />
                </div>
            </div>
        </Panel>
    </div>
</template>

<script lang="ts" setup>
import { computed, onMounted } from "vue";
import { useRouter } from "vue-router";
import Panel from "@renderer/components/common/Panel.vue";
import Button from "@renderer/components/controls/Button.vue";
import DifficultySelect from "@renderer/components/singleplayer/DifficultySelect.vue";
import MissionCard from "@renderer/components/singleplayer/MissionCard.vue";
import { useContentText } from "@renderer/composables/useContentText";
import { useTypedI18n } from "@renderer/i18n";
import { singleplayerLogic } from "@renderer/logic/singleplayer";
import { settingsStore } from "@renderer/store/settings.store";
import { singleplayerStore } from "@renderer/store/singleplayer.store";
import { missionStatus } from "@shared/content/campaign-progress";
import { type ContentSource, isSameItem, type SingleplayerCampaign } from "@shared/content/singleplayer";

const { source, rootId, id } = defineProps<{
    source: string;
    rootId: string;
    id: string;
}>();

const { t } = useTypedI18n();
const loadError = computed(() => singleplayerLogic.loadErrorOf());
const savesLoadError = computed(() => singleplayerLogic.savesLoadErrorOf());
const text = useContentText();
const router = useRouter();

const campaign = computed(
    () =>
        singleplayerStore.content?.campaigns.find((campaign) => isSameItem(campaign, { source: source as ContentSource, rootId, id })) as
            | SingleplayerCampaign
            | undefined
);
const state = computed(() => campaign.value && singleplayerLogic.campaignState(campaign.value));
const saveStatus = computed(() => (campaign.value ? singleplayerLogic.campaignSaveStatus(campaign.value) : "compatible"));
const variables = computed(() => (campaign.value ? singleplayerLogic.variablesOf(campaign.value) : {}));
const saveError = computed(() => campaign.value && singleplayerLogic.saveErrorOf("campaign", campaign.value));
// A campaign keeps one saved game, of whichever mission it was; starting any of its missions discards it.
const suspended = computed(() => campaign.value && singleplayerLogic.suspendedOf("campaign", campaign.value));

onMounted(() => {
    if (!singleplayerStore.content) {
        singleplayerLogic.loadContent();
    }
});
</script>

<style lang="scss" scoped>
.logo {
    max-height: 48px;
}

.difficulty {
    width: 300px;
}

.cards {
    display: grid;
    gap: var(--space-lg);
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
}
</style>
