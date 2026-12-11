<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="flex-col gap-lg flex-grow fullheight">
        <div class="flex-row gap-md">
            <SearchBox v-model="searchVal" />
            <Select
                v-model="sortMethod"
                :options="sortMethods"
                :label="t('lobby.components.maps.mapListComponents.sortBy')"
                :optionLabel="(method: SortMethod) => t(method.labelKey)"
            />
        </div>

        <div class="flex-col flex-grow fullheight">
            <div class="scroll-container" style="overflow-y: scroll" ref="el">
                <div class="maps" :class="{ compact }">
                    <TransitionGroup name="maps-list">
                        <MapOverviewCard
                            v-for="map in maps"
                            :key="map.springName"
                            :map="map"
                            :compact="compact"
                            :selected="selected?.has(map.springName)"
                            @click="mapSelected(map)"
                        />
                    </TransitionGroup>
                    <div v-if="(maps?.length || 0) <= 0">
                        <h4>{{ t("lobby.components.maps.mapListComponents.noMapsFound") }}</h4>
                        <span>{{ t("lobby.components.maps.mapListComponents.pleaseTryDifferent") }}</span>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script lang="ts" setup>
/**
 * TODO:
 * - Similar to online map browser
 * - Indicator whether map is installed or not
 * - Easy one click install button
 * - Demo map button that launches a simple offline game on the map
 */
import { Ref, ref } from "vue";

import SearchBox from "@renderer/components/controls/SearchBox.vue";
import Select from "@renderer/components/controls/Select.vue";
import MapOverviewCard from "@renderer/components/maps/MapOverviewCard.vue";
import { type MapData } from "@main/content/maps/map-data";
import type { GameType, Terrain } from "@main/content/maps/map-metadata";
import { db } from "@renderer/store/db";
import { useDexieLiveQueryWithDeps } from "@renderer/composables/useDexieLiveQuery";
import type { MapFilterState } from "@renderer/components/maps/filters/map-filter-state";

import { useInfiniteScroll } from "@vueuse/core";
import { useTypedI18n, type TranslationKey } from "@renderer/i18n";
import { editionLogic } from "@renderer/logic/edition";
const { t } = useTypedI18n();

const props = defineProps<{
    filters: MapFilterState;
    selected?: ReadonlySet<string>;
    compact?: boolean;
}>();

type SortMethod = { labelKey: TranslationKey; dbKey: string };

const sortMethods: SortMethod[] = [
    { labelKey: "lobby.components.maps.mapListComponents.labelName", dbKey: "displayName" },
    { labelKey: "lobby.components.maps.mapListComponents.labelSize", dbKey: "mapWidth" },
];
const sortMethod: Ref<SortMethod | undefined> = ref(sortMethods.at(0));
const searchVal = ref("");
const emit = defineEmits<{
    (event: "map-selected", map: MapData): void;
}>();

const limit = ref(30);
const el = ref<HTMLElement | null>(null);
useInfiniteScroll(
    el,
    () => {
        limit.value += 30;
    },
    { distance: 300, interval: 550 }
);

function filteredMaps(sortKey?: string) {
    const filters = props.filters;
    const { terrain, gameType } = filters;
    const terrainFilters = (Object.keys(terrain) as Terrain[]).filter((key) => Boolean(terrain[key]));
    const gameTypeFilters = (Object.keys(gameType) as GameType[]).filter((key) => Boolean(gameType[key]));
    const search = searchVal.value.toLocaleLowerCase();
    const canAcquireMap = editionLogic.canAcquire("map");

    const source = sortKey ? db.maps.orderBy(sortKey) : db.maps;
    return source.filter((map) => {
        const favorites = !filters.favoritesOnly || map.isFavorite;
        const downloaded = (!filters.downloadedOnly && canAcquireMap) || map.isInstalled;
        return Boolean(
            map.displayName.toLocaleLowerCase().includes(search) &&
                filters.minPlayers <= map.playerCountMax &&
                filters.maxPlayers >= map.playerCountMax &&
                (terrainFilters.length === 0 || terrainFilters.every((t) => map.terrain.includes(t))) &&
                (gameTypeFilters.length === 0 || gameTypeFilters.some((g) => map.tags.includes(g))) &&
                favorites &&
                downloaded
        );
    });
}

const maps = useDexieLiveQueryWithDeps([searchVal, sortMethod, limit, () => props.filters], () =>
    filteredMaps(sortMethod.value?.dbKey || "displayName")
        .limit(limit.value)
        .toArray()
);

defineExpose({
    /** All matching maps, not just those scrolled into view. */
    matchingMapNames: () => filteredMaps().primaryKeys() as Promise<string[]>,
});

function mapSelected(map: MapData) {
    emit("map-selected", map);
}
</script>

<style lang="scss" scoped>
.maps {
    display: grid;
    grid-gap: 15px;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    padding-right: 10px;
    &.compact {
        grid-gap: 8px;
        grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    }
}

// Transition
.maps-list-move,
.maps-list-enter-active,
.maps-list-leave-active {
    transition: all 0.5s ease;
}
.maps-list-enter-from,
.maps-list-leave-to {
    opacity: 0;
    // transform: translateX(0, 30px);
}
.maps-list-leave-active {
    position: absolute;
}
</style>
