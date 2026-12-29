<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="map-container" :style="{ aspectRatio: mapTextureUrl ? 'auto' : 1 }">
        <div v-if="noPreview" class="map">
            <img :src="defaultMiniMap" />
        </div>
        <div v-else class="map">
            <img :src="mapTextureUrl" />
            <div class="boxes">
                <div v-for="team in teams" :key="team.allyTeamId" v-startBox="team.startBox" class="box" />
            </div>
            <div class="start-positions">
                <div
                    v-for="(player, index) in replay?.contenders.filter((p) => p.startPos)"
                    :key="index"
                    v-startPos="[{ x: player.startPos?.x, y: player.startPos?.z }, mapWidthElmos, mapHeightElmos]"
                    v-setPlayerColor="player.rgbColor"
                    class="start-pos"
                >
                    <div class="start-pos-tooltip">
                        <img v-if="player.faction === 'Armada'" src="/src/renderer/assets/images/factions/armada_faction.png" />
                        <img v-else-if="player.faction === 'Cortex'" src="/src/renderer/assets/images/factions/cortex_faction.png" />
                        <img v-else src="/src/renderer/assets/images/factions/unknown_faction.png" />
                        <span>{{ player.name }}</span>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { Replay } from "@main/replays/replay";
import { useDexieLiveQueryWithDeps } from "@renderer/composables/useDexieLiveQuery";
import { useImageBlobUrlCache } from "@renderer/composables/useImageBlobUrlCache";
import { db } from "@renderer/store/db";
import { computed, defineComponent, ref, watch } from "vue";
import vStartBox from "@renderer/directives/vStartBox";
import vStartPos from "@renderer/directives/vStartPos";
import vSetPlayerColor from "@renderer/directives/vSetPlayerColor";
import defaultMiniMap from "/src/renderer/assets/images/default-minimap.png?url";

const props = defineProps<{
    replay: Replay | null;
}>();

const teams = ref(props.replay?.teams || []);

watch(
    () => props.replay,
    () => {
        if (props.replay) teams.value = props.replay.teams;
    }
);

defineComponent({
    directives: {
        startBox: vStartBox,
        startPos: vStartPos,
        setPlayerColor: vSetPlayerColor,
    },
});

const map = useDexieLiveQueryWithDeps([() => props.replay?.mapSpringName], () => {
    if (!props.replay) throw new Error("unable to access replay");

    return db.maps.get(props.replay.mapSpringName);
});
const mapWidthElmos = computed(() => (map.value?.mapWidth ? map.value.mapWidth * 512 : null));
const mapHeightElmos = computed(() => (map.value?.mapHeight ? map.value.mapHeight * 512 : null));
const cache = useImageBlobUrlCache();
const mapTextureUrl = computed(() => {
    if (!map.value?.imagesBlob?.preview) {
        return defaultMiniMap;
    }
    return cache.get(map.value.springName, map.value.imagesBlob?.preview);
});
const noPreview = computed(() => !map.value?.imagesBlob?.preview);
</script>

<style lang="scss" scoped>
.map-container {
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--line-subtle);
    background-color: var(--scrim-2);
}

.map {
    height: 100%;
    position: relative;
    object-fit: contain;
    display: flex;
    justify-content: center;
    align-items: center;
    overflow: hidden;
    img {
        max-height: 100%;
        width: 100%;
        // image-rendering: pixelated;
    }
}

.boxes {
    position: absolute;
    width: 100%;
    height: 100%;
}

.box {
    position: absolute;
    background: color-mix(in srgb, var(--accent-danger) 30%, transparent);
    border: 1px solid var(--line-strong);
    box-sizing: border-box;
    &:nth-child(1) {
        background: color-mix(in srgb, var(--accent-confirm) 30%, transparent);
    }
}

.start-positions {
    position: absolute;
    width: 100%;
    height: 100%;
    z-index: 0;
}

.start-pos {
    position: absolute;
    width: 14px;
    height: 14px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--shadow-3);
    box-shadow: 1px 1px var(--shadow-3);
    transform: translateX(-6px) translateY(-6px);
    &-tooltip {
        display: flex;
        align-items: center;
        position: absolute;
        transform: translateX(-50%);
        left: 6px;
        bottom: 13px;
        font-size: var(--font-size-12);
        width: max-content;
        .left &,
        .right & {
            bottom: -2px;
            transform: none;
        }
        .left & {
            left: 16px;
        }
        .right & {
            right: 16px;
            left: initial;
        }
        img {
            height: 16px;
            width: 16px;
        }
    }
}
</style>
