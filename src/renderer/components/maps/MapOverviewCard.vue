<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="map" :class="{ selected, compact }">
        <div class="background" :style="`background-image: url('${imageUrl}')`"></div>
        <Icon class="favorite" v-if="map && isFavoriteMap(map.springName)" :icon="heartIcon" />
        <Icon class="selected-check" v-if="selected" :icon="checkIcon" />
        <div class="name">
            {{ map?.displayName }}
        </div>
        <div v-if="!compact" class="attributes bl">
            <div class="flex-row flex-center-items gap-sm"><Icon :icon="gridIcon" />{{ mapSize }}</div>
            <div class="flex-row flex-center-items gap-sm">
                <Icon :icon="personIcon" />{{ map?.playerCountMin }} - {{ map?.playerCountMax }}
            </div>
        </div>
        <div v-if="!compact" class="attributes br flex-row gap-sm">
            <TerrainIcon v-for="terrain in map?.terrain" :terrain="terrain" v-bind:key="terrain" />
        </div>
    </div>
</template>

<script lang="ts" setup>
import defaultMiniMap from "/src/renderer/assets/images/default-minimap.png?url";
import { computed } from "vue";
import { useImageBlobUrlCache } from "@renderer/composables/useImageBlobUrlCache";
import { MapData } from "@main/content/maps/map-data";
import { isFavoriteMap } from "@renderer/logic/favorite-maps";
import TerrainIcon from "@renderer/components/maps/filters/TerrainIcon.vue";
import { Icon } from "@iconify/vue";
import personIcon from "@iconify-icons/mdi/person-multiple";
import gridIcon from "@iconify-icons/mdi/grid";
import heartIcon from "@iconify-icons/mdi/heart";
import checkIcon from "@iconify-icons/mdi/check-bold";
import { useTypedI18n } from "@renderer/i18n";
const { t } = useTypedI18n();

const props = defineProps<{
    map: MapData | undefined;
    selected?: boolean;
    compact?: boolean;
}>();

const cache = useImageBlobUrlCache();
const mapSize = computed(() =>
    props.map ? props.map.mapWidth + "x" + props.map.mapHeight : t("lobby.components.maps.mapOverviewCard.sizeUnknown")
);
const imageUrl = computed(() =>
    props.map?.imagesBlob?.preview ? cache.get(props.map?.springName, props.map?.imagesBlob?.preview) : defaultMiniMap
);
</script>

<style lang="scss" scoped>
@use "@renderer/styles/_mixins.scss" as *;
.map {
    will-change: transform, opacity;
    aspect-ratio: 1;
    position: relative;
    overflow: hidden;
    &:after {
        @include fullsize;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        box-shadow:
            inset 0 1px 0 var(--shadow-2),
            inset 0 -1px 0 var(--shadow-2),
            inset 1px 0 0 var(--shadow-2),
            inset -1px 0 0 var(--shadow-2);
        border: 3px solid var(--shadow-1);
        z-index: 5;
    }
    &:hover {
        .name {
            opacity: 0;
        }
        .background {
            transform: scale(1.01);
            transition: 0.2s ease-in-out;
            &:after {
                opacity: 0;
                transition: 0.2s ease-in-out;
            }
        }
        .attributes {
            opacity: 0;
        }
        .favorite {
            opacity: 0;
            transition: opacity 0.2s;
        }
    }
}
.background {
    position: absolute;
    width: 100%;
    height: 100%;
    background-size: cover;
    background-repeat: no-repeat;
    background-position: center;
    position: relative;
    transform: scale(1.1);
    will-change: transform;
    z-index: 0;
    &:after {
        @include fullsize;
        z-index: 1;
        background: linear-gradient(transparent, var(--scrim-3), transparent);
        transition: 0.2s opacity ease-in-out;
    }
    transition: 0.2s ease-in-out;
}
.selected-check {
    position: absolute;
    top: 6px;
    left: 6px;
    z-index: 6;
    font-size: var(--font-size-24);
    padding: var(--space-xs);
    background: var(--scrim-3);
}
.map.selected:after {
    border-color: var(--text-primary);
}
.map.compact .name {
    font-size: var(--font-size-16);
    padding: var(--space-sm);
}
.favorite {
    position: absolute;
    top: 10px;
    right: 10px;
    transition: 0.2s opacity;
    background: var(--scrim-1);
    border: 1px solid var(--shadow-1);
    font-size: var(--font-size-24);
    padding: var(--space-xs);
}
.name {
    @include fullsize;
    top: 0;
    left: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    word-break: break-word;
    padding: var(--space-md);
    font-size: var(--font-size-36);
    font-weight: var(--font-weight-semibold);
    text-shadow: 2px 2px 0px var(--shadow-3);
    transition: 0.2s opacity;
}
.attributes {
    position: absolute;
    border: 1px solid var(--shadow-1);
    background: var(--scrim-1);
    font-size: var(--font-size-16);
    font-weight: var(--font-weight-semibold);
    padding: var(--space-xs) var(--space-sm);
    transition: 0.2s opacity;

    &.bl {
        bottom: 10px;
        left: 10px;
    }
    &.br {
        bottom: 10px;
        right: 10px;
        flex-wrap: wrap-reverse;
        justify-content: flex-end;
        max-width: 55%;
    }
}
</style>
