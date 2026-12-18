<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Modal :title="title" style="height: 80vh; width: 80vw; max-width: 1440px">
        <div class="layout">
            <div class="map-filters">
                <MapFiltersComponent v-model:filters="filters" />
            </div>
            <MapListComponent :filters="filters" @map-selected="mapSelected" />
        </div>
    </Modal>
</template>

<script lang="ts" setup>
import { ref } from "vue";
import { MapData } from "@main/content/maps/map-data";
import Modal from "@renderer/components/common/Modal.vue";
import MapFiltersComponent from "@renderer/components/maps/MapFiltersComponent.vue";
import MapListComponent from "@renderer/components/maps/MapListComponent.vue";
import { createMapFilterState } from "@renderer/components/maps/filters/map-filter-state";

defineProps<{
    title: string;
}>();

const emit = defineEmits(["mapSelected"]);

const filters = ref(createMapFilterState());

function mapSelected(map: MapData) {
    emit("mapSelected", map);
}
</script>

<style lang="scss" scoped>
.layout {
    display: flex;
    flex-direction: row;
    gap: var(--space-xl);
    height: 100%;
}
.map-filters {
    width: 300px;
    display: flex;
    flex-direction: column;
    gap: var(--space-xl);
}
</style>
