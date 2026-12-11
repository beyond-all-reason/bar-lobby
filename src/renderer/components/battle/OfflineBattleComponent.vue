<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="battle-container">
        <div class="main-content">
            <div class="player-list">
                <Playerlist />
            </div>
            <div class="options">
                <MapBattlePreview :map="battleStore.battleOptions.map" :map-options="battleStore.battleOptions.mapOptions" />
                <div class="flex-row flex-space-between">
                    <div class="flex-row gap-lg flex-center-items">
                        <div class="flex-row flex-center-items gap-sm">
                            <Icon :icon="personIcon" />{{ map?.playerCountMin }} - {{ map?.playerCountMax }}
                        </div>
                        <div class="flex-row flex-center-items gap-sm">
                            <Icon :icon="gridIcon" />{{ map?.mapWidth }} x {{ map?.mapHeight }}
                        </div>
                    </div>
                    <div class="flex-row flex-justify-end">
                        <div class="flex-row flex-center-items gap-sm">
                            <TerrainIcon v-for="terrain in map?.terrain" :terrain="terrain" v-bind:key="terrain" />
                        </div>
                    </div>
                </div>
                <div class="flex-row gap-md">
                    <Select
                        :modelValue="battleStore.battleOptions.map"
                        :options="mapListOptions"
                        data-key="springName"
                        label="Map"
                        optionLabel="springName"
                        :filter="true"
                        class="fullwidth"
                        @update:model-value="onMapSelected"
                    />
                    <Button v-tooltip.left="'Open map selector'" @click="openMapList">
                        <Icon :icon="listIcon" height="23" />
                    </Button>
                    <Button v-tooltip.left="'Configure map options'" @click="openMapOptions">
                        <Icon :icon="cogIcon" height="23" />
                    </Button>
                    <MapListModal
                        v-model="mapListOpen"
                        :title="t('lobby.components.battle.offlineBattleComponent.maps')"
                        @map-selected="onMapSelected"
                    />
                    <MapOptionsModal
                        v-if="battleStore.battleOptions.map"
                        v-model="mapOptionsOpen"
                        :map="battleStore.battleOptions.map"
                        :map-options="battleStore.battleOptions.mapOptions"
                        :teams="battleStore.teams"
                        @update:map-options="battleLogic.setMapOptions($event)"
                        @add-team="battleLogic.addTeam"
                        @remove-team="battleLogic.removeTeam"
                    />
                </div>
                <GameModeComponent />
                <div v-if="settingsStore.devMode">
                    <Select
                        :modelValue="battleStore.battleOptions.gameVersion"
                        :options="gameListOptions"
                        optionLabel="gameVersion"
                        optionValue="gameVersion"
                        label="Game"
                        :filter="true"
                        :placeholder="battleStore.battleOptions.gameVersion"
                        @update:model-value="onGameSelected"
                    />
                </div>
                <div v-if="settingsStore.devMode">
                    <Select
                        :modelValue="enginesStore.selectedEngineVersion"
                        @update:model-value="selectEngineVersion"
                        :options="installedEngineVersions"
                        data-key="id"
                        optionLabel="id"
                        label="Engine"
                        :filter="true"
                        class="fullwidth"
                    />
                </div>
                <div class="flex-row flex-bottom gap-md flex-grow">
                    <div class="fullwidth" v-if="map">
                        <Button v-if="gameStore.status === GameStatus.LOADING" class="fullwidth grey flex-grow" disabled>{{
                            t("lobby.components.battle.offlineBattleComponent.gameIsStarting")
                        }}</Button>
                        <Button v-else-if="gameStore.status === GameStatus.RUNNING" class="fullwidth grey flex-grow" disabled>{{
                            t("lobby.components.battle.offlineBattleComponent.gameIsRunning")
                        }}</Button>
                        <DownloadContentButton
                            v-else
                            :maps="[map.springName]"
                            :engines="battleStore.battleOptions.engineVersion ? [battleStore.battleOptions.engineVersion] : []"
                            :games="battleStore.battleOptions.gameVersion ? [battleStore.battleOptions.gameVersion] : []"
                            @click="battleLogic.startBattle"
                            >{{ t("lobby.components.battle.offlineBattleComponent.startTheGame") }}</DownloadContentButton
                        >
                    </div>
                    <Button v-else class="fullwidth green flex-grow" disabled>{{
                        t("lobby.components.battle.offlineBattleComponent.startTheGame")
                    }}</Button>
                </div>
            </div>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { ref, computed } from "vue";
import { useTypedI18n } from "@renderer/i18n";
import Playerlist from "@renderer/components/battle/Playerlist.vue";
import Select from "@renderer/components/controls/Select.vue";
import { Icon } from "@iconify/vue";
import MapListModal from "@renderer/components/battle/MapListModal.vue";
import MapOptionsModal from "@renderer/components/battle/MapOptionsModal.vue";
import { battleLogic } from "@renderer/logic/battle";
import { battleStore } from "@renderer/store/battle.store";
import Button from "@renderer/components/controls/Button.vue";

const { t } = useTypedI18n();
import { db } from "@renderer/store/db";
import listIcon from "@iconify-icons/mdi/format-list-bulleted";
import cogIcon from "@iconify-icons/mdi/cog";
import { useDexieLiveQuery, useDexieLiveQueryWithDeps } from "@renderer/composables/useDexieLiveQuery";
import MapBattlePreview from "@renderer/components/maps/MapBattlePreview.vue";
import { MapData } from "@main/content/maps/map-data";
import { settingsStore } from "@renderer/store/settings.store";
import GameModeComponent from "@renderer/components/battle/GameModeComponent.vue";
import { selectGameVersion } from "@renderer/logic/game";
import { GameStatus, gameStore } from "@renderer/store/game.store";
import DownloadContentButton from "@renderer/components/controls/DownloadContentButton.vue";
import { editionLogic } from "@renderer/logic/edition";
import { selectEngineVersion } from "@renderer/logic/engine";
import { enginesStore, installedEngineVersions } from "@renderer/store/engine.store";
import TerrainIcon from "@renderer/components/maps/filters/TerrainIcon.vue";
import personIcon from "@iconify-icons/mdi/person-multiple";
import gridIcon from "@iconify-icons/mdi/grid";

const mapListOpen = ref(false);
const mapOptionsOpen = ref(false);
const mapListOptions = useDexieLiveQuery(() =>
    editionLogic.canAcquire("map") ? db.maps.toArray() : db.maps.filter((map) => !!map.isInstalled).toArray()
);
const gameListOptions = computed(() => {
    return Array.from(gameStore.availableGameVersions.values());
});

const map = useDexieLiveQueryWithDeps([() => battleStore.battleOptions.map], () => {
    if (!battleStore.battleOptions.map) return;
    return db.maps.get(battleStore.battleOptions.map.springName);
});

function openMapList() {
    mapListOpen.value = true;
}

function openMapOptions() {
    mapOptionsOpen.value = true;
}

function onGameSelected(gameVersion: string) {
    // battle.store mirrors the selection into battleOptions.gameVersion.
    selectGameVersion(gameVersion);
}

function onMapSelected(map: MapData) {
    battleLogic.setMap(map);
    mapListOpen.value = false;
}
</script>

<style lang="scss" scoped>
.battle-container {
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.title {
    font-size: 30px;
    line-height: 1.2;
}
.player-list {
    display: flex;
    flex-direction: column;
    flex-grow: 1;
    gap: 10px;
    height: 100%;
}
.options {
    display: flex;
    flex-direction: column;
    gap: 10px;
    height: 100%;
    width: 400px;
}
.main-content {
    display: flex;
    flex-direction: row;
    gap: 10px;
    height: 100%;
}
.footer {
    display: flex;
    flex-direction: row;
    gap: 10px;
}

.edit-title {
    padding: 5px;
    color: rgba(255, 255, 255, 0.5);
    &:hover {
        color: #fff;
    }
}

.subtitle {
    font-size: 16px;
}

.checkbox {
    margin-right: 10px;
}
</style>
