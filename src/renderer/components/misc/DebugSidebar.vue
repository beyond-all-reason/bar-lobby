<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="debug-sidebar" :class="{ active }">
        <div class="toggle">
            <Button @click="active = !active">
                <Icon :icon="tools" :height="20" />
            </Button>
        </div>
        <Select
            :modelValue="currentRoute"
            :label="t('lobby.components.misc.debugSidebar.view')"
            :options="routes"
            :filter="true"
            optionLabel="path"
            optionValue="path"
            :placeholder="currentRoute.path"
            class="fullwidth"
            @update:model-value="onRouteSelect"
        />
        <Button to="/debug"> {{ t("lobby.components.misc.debugSidebar.debugSandbox") }} </Button>
        <Button @click="openSettings"> {{ t("lobby.components.misc.debugSidebar.openSettingsFile") }} </Button>
        <Button @click="openConfigFile"> {{ t("lobby.components.misc.debugSidebar.openConfigFile") }} </Button>
        <Button @click="openAssetsDir"> {{ t("lobby.components.misc.debugSidebar.openAssetsDir") }} </Button>
        <Button @click="openStateDir"> {{ t("lobby.components.misc.debugSidebar.openStateDir") }} </Button>
        <Button @click="openStartScript"> {{ t("lobby.components.misc.debugSidebar.openStartScript") }} </Button>
        <Button @click="openSyncLobbyContentTool"> {{ t("lobby.components.misc.debugSidebar.syncLobbyContent") }} </Button>
        <Button @click="causeError"> {{ t("lobby.components.misc.debugSidebar.causeError") }} </Button>
        <Button @click="createParty"> {{ t("lobby.components.misc.debugSidebar.createParty") }} </Button>
        <Button @click="nextBackground">
            {{ t("lobby.components.misc.debugSidebar.nextBackground") }} ({{ backgroundIndex + 1 }}/{{ backgrounds.length }})
        </Button>
        <Button v-if="brandingLogic.packInstalled.value" @click="toggleBranded">
            {{
                brandingLogic.isBranded.value
                    ? t("lobby.components.misc.debugSidebar.brandedOn")
                    : t("lobby.components.misc.debugSidebar.brandedOff")
            }}
        </Button>
        <Button v-if="infosStore.features.officialContent" @click="toggleOfficialContent">
            {{
                editionLogic.officialContent.value
                    ? t("lobby.components.misc.debugSidebar.officialContentOn")
                    : t("lobby.components.misc.debugSidebar.officialContentOff")
            }}
        </Button>
        <!-- The campaign: open any mission of it, and pass or fail the one on show without playing it. -->
        <template v-if="missionOptions.length">
            <Select
                :modelValue="shownMissionId"
                :options="missionOptions"
                optionLabel="label"
                optionValue="id"
                :label="t('lobby.components.misc.debugSidebar.campaignMission')"
                :placeholder="t('lobby.components.misc.debugSidebar.campaignMissionPick')"
                class="fullwidth"
                @update:model-value="openMission"
            />
            <div class="pair">
                <Button :disabled="!canFinish" @click="reportResult('victory')">{{
                    t("lobby.components.misc.debugSidebar.passMission")
                }}</Button>
                <Button :disabled="!canFinish" @click="reportResult('failure')">{{
                    t("lobby.components.misc.debugSidebar.failMission")
                }}</Button>
            </div>
        </template>

        <Select
            :modelValue="gameStore.selectedGameVersion"
            :options="gameListOptions"
            optionLabel="gameVersion"
            :label="t('lobby.components.misc.debugSidebar.game')"
            :filter="true"
            @update:model-value="onGameSelected"
        />

        <Select
            :modelValue="enginesStore.selectedEngineVersion"
            :options="installedEngineVersions"
            data-key="id"
            option-label="id"
            :label="t('lobby.components.misc.debugSidebar.engine')"
            :filter="true"
            class="fullwidth"
            @update:model-value="selectEngineVersion"
        />
        <Button @click="serverSettingsOpen = true">{{ t("lobby.components.misc.debugSidebar.lobbyServerSettings") }}</Button>
        <Button v-for="tool in sceneDevToolsOffered" :key="tool.id" @click="sceneDevToolsOpen[tool.id] = true">{{ tool.label }}</Button>
        <Button @click="teamGameOpen = true">{{ t("lobby.components.misc.debugSidebar.teamGame") }}</Button>
        <Button :disabled="launchingEditor" @click="launchEditor('map')">{{ t("lobby.components.misc.debugSidebar.mapEditor") }}</Button>
        <Button :disabled="launchingEditor" @click="launchEditor('mission')">{{
            t("lobby.components.misc.debugSidebar.missionEditor")
        }}</Button>
        <SyncDataDirsDialog v-model="syncLobbyContentToolOpen" />
        <TeamGameDialog v-model="teamGameOpen" />
    </div>
</template>

<script lang="ts" setup>
import { Icon } from "@iconify/vue";
import tools from "@iconify-icons/mdi/tools";
import { ref, computed } from "vue";
import { useRouter } from "vue-router";

import Button from "@renderer/components/controls/Button.vue";
import Select from "@renderer/components/controls/Select.vue";
import SyncDataDirsDialog from "@renderer/components/misc/SyncDataDirsDialog.vue";
import TeamGameDialog from "@renderer/components/misc/TeamGameDialog.vue";
import { selectGameVersion } from "@renderer/logic/game";
import { gameStore } from "@renderer/store/game.store";
import { selectEngineVersion } from "@renderer/logic/engine";
import { enginesStore, installedEngineVersions } from "@renderer/store/engine.store";
import { GameVersion } from "@main/content/game/game-version";
import { inject, Ref } from "vue";
import { useTypedI18n } from "@renderer/i18n";
import { partyLogic } from "@renderer/logic/party";
import { teamGameLogic } from "@renderer/logic/team-game";
import { notificationsApi } from "@renderer/api/notifications";
import type { TeamGameEditor } from "@shared/team-game";
import { alertRequestFailure } from "@renderer/utils/alert-request-failure";
import { shellApi } from "@renderer/api/shell";
import { brandingLogic } from "@renderer/logic/branding";
import { CAMPAIGN_PATH } from "@renderer/composables/useCampaignRoute";
import { useContentText } from "@renderer/composables/useContentText";
import {
    campaignFlow,
    campaignFlowLogic,
    canFinish,
    currentCampaign,
    devCampaign,
    devMissions,
    onShow,
} from "@renderer/logic/campaign-flow";
import { editionLogic } from "@renderer/logic/edition";
import { infosStore } from "@renderer/store/infos.store";
import { currentBackground } from "@renderer/logic/background";
import { forgetScenePictures } from "@renderer/logic/scene";
import { sceneDevToolsOffered } from "@renderer/logic/scene-driver";
import type { MissionOutcome } from "@shared/content/campaign-progress";
const { t } = useTypedI18n();

const active = ref(false);
const syncLobbyContentToolOpen = ref(false);
const teamGameOpen = ref(false);
const launchingEditor = ref(false);

const serverSettingsOpen = inject<Ref<boolean>>("serverSettingsOpen")!;
const sceneDevToolsOpen = inject<Record<string, boolean>>("sceneDevToolsOpen")!;

const router = useRouter();
const routes = router.getRoutes().sort((a, b) => a.path.localeCompare(b.path));
const currentRoute = router.currentRoute;

const gameListOptions = computed(() => {
    return Array.from(gameStore.availableGameVersions.values());
});

async function onGameSelected(gameVersion: GameVersion) {
    selectGameVersion(gameVersion);
}

async function onRouteSelect(newRoute: string) {
    console.log("Navigating to", newRoute);
    await router.replace(newRoute);
}

function openSettings() {
    shellApi.openSettingsFile();
}

async function openConfigFile() {
    shellApi.openConfigFile();
}

function openAssetsDir() {
    shellApi.openAssetsDir();
}

function openStateDir() {
    shellApi.openStateDir();
}

function openStartScript() {
    shellApi.openStartScript();
}

function openSyncLobbyContentTool() {
    syncLobbyContentToolOpen.value = true;
}

const backgrounds = brandingLogic.backgroundPool();
const backgroundIndex = ref(backgrounds.findIndex((url) => url === currentBackground.value));

// Branded or unbranded, as an install with no pack would look. The pictures are chosen again from the mode's pool.
function toggleBranded() {
    brandingLogic.toggleBrandedMode();
    forgetScenePictures();
    backgroundIndex.value = 0;
    currentBackground.value = brandingLogic.backgroundPool()[0];
}

// Official content shown or not, as an edition without it would look. The campaign goes back to its select screen,
// which is where that edition differs.
function toggleOfficialContent() {
    editionLogic.toggleOfficialContent();
    campaignFlowLogic.toSelect();
}

// Every mission of the campaign the flow has open, or else of the first campaign, in the campaign's order, those the
// save has not reached among them. Choosing one opens its overview, on the campaign's view.
const text = useContentText();
const missionOptions = computed(() =>
    devMissions.value.map((entry) => ({
        id: entry.id,
        label: `${entry.number} · ${entry.id} · ${text(entry.titleKey, ...entry.language)}`,
    }))
);
// The mission on show, while a campaign's mission is.
const shownMissionId = computed(() => (campaignFlow.step !== "select" && currentCampaign.value ? onShow.value?.id : undefined));
async function openMission(missionId: string) {
    if (!devCampaign.value) return;
    campaignFlowLogic.openMission(devCampaign.value, missionId);
    if (router.currentRoute.value.path !== CAMPAIGN_PATH) await router.push(CAMPAIGN_PATH);
}

// A win or a loss for the mission on show, recorded and shown as a played one is. Not while a result is on show.
async function reportResult(outcome: MissionOutcome) {
    if (canFinish.value) await campaignFlowLogic.finish(outcome);
}

function nextBackground() {
    if (!backgrounds.length) return;
    backgroundIndex.value = (backgroundIndex.value + 1) % backgrounds.length;
    currentBackground.value = backgrounds[backgroundIndex.value];
    console.log("Background", backgroundIndex.value + 1, currentBackground.value);
}

// Both editors run in the campaign team game.
async function launchEditor(editor: TeamGameEditor) {
    launchingEditor.value = true;
    try {
        const failure = await teamGameLogic.launchEditor(editor);
        if (failure)
            notificationsApi.alert({
                text: t(teamGameLogic.failureKey(failure.reason), { details: failure.details ?? "" }),
                severity: "error",
            });
    } finally {
        launchingEditor.value = false;
    }
}

async function createParty() {
    try {
        await partyLogic.create();
    } catch (error) {
        alertRequestFailure(error, "party/create");
    }
}

function causeError() {
    const x = null;
    /* eslint-disable */
    // @ts-expect-error: testing an intentional error
    const j = x.hello;
    /* eslint-enable */
}
</script>

<style lang="scss" scoped>
.debug-sidebar {
    position: fixed;
    top: 0;
    right: 0;
    width: 300px;
    height: 100%;
    z-index: 15;
    background: var(--bg);
    border-left: 1px solid var(--line-strong);
    transform: translateX(100%);
    transition: transform 0.1s;
    padding: var(--space-md);
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: var(--space-md);
    &.active {
        transform: translateX(0);
        box-shadow: -5px 0 5px var(--shadow-3);
    }
    // Two buttons side by side, sharing the row.
    .pair {
        display: flex;
        gap: var(--space-md);
        > * {
            flex: 1;
        }
    }
    .toggle {
        position: absolute;
        bottom: 0;
        left: 0;
        :deep(.button) {
            transform: translateX(-100%);
            background: var(--bg);
            border: 1px solid var(--line-strong);
            border-right: none;
            border-bottom: none;
            box-shadow: -5px 2px 5px var(--shadow-3);
            &:hover {
                background: var(--bg-2);
            }
        }
    }
}
</style>
