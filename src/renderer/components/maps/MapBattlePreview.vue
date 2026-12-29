<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="map-container" :class="{ shrinkable: props.shrinkable }">
        <div v-if="props.map" class="map" :style="aspectRatioDrivenStyle">
            <img loading="lazy" :src="mapTextureUrl" />
            <!--
            When the active arrangement has polygon-shaped startboxes (3+ vertex
            ring), render a read-only SVG overlay only — the rect-div drag
            handles are suppressed. The user "breaks free" into custom rect
            edit mode by picking a different preset in the map options modal.
            This matches the BYAR-Chobby#1184 behaviour reviewers approved.
            For pure-rectangle arrangements (or custom mode), the existing rect
            divs render with full drag/resize affordance unchanged.
            -->
            <div v-if="props.mapOptions.startPosType === StartPosType.Boxes && boxes && !polygonMode" class="boxes">
                <slot name="boxes" :boxes="boxes">
                    <div v-for="(box, i) in boxes" :key="`box${i}`" v-startBox="box" class="box">
                        <span>{{ i + 1 }}</span>
                    </div>
                </slot>
            </div>
            <svg
                v-if="props.mapOptions.startPosType === StartPosType.Boxes && polygonMode"
                class="polygon-overlay"
                viewBox="0 0 200 200"
                preserveAspectRatio="none"
            >
                <path
                    v-for="shape in polygonOverlays"
                    :key="`poly${shape.index}`"
                    :d="shape.path"
                    stroke-dasharray="6, 6"
                    stroke-width="1.5"
                    vector-effect="non-scaling-stroke"
                />
            </svg>
            <div v-if="props.mapOptions.startPosType === StartPosType.Boxes && polygonMode" class="polygon-labels">
                <span
                    v-for="shape in polygonOverlays"
                    :key="`label${shape.index}`"
                    :style="{ left: `${shape.labelX / 2}%`, top: `${shape.labelY / 2}%` }"
                >
                    {{ shape.index + 1 }}
                </span>
            </div>
            <div v-if="props.mapOptions.startPosType in [StartPosType.Fixed, StartPosType.Random]" class="start-positions">
                <div
                    v-for="(side, sideIndex) in props.map?.startPos?.team?.[props.mapOptions.fixedPositionsIndex ?? 0]?.sides"
                    :key="`side${sideIndex}`"
                >
                    <div
                        v-for="(spawnPoint, spIndex) in side.starts"
                        :key="`startPos${spIndex}`"
                        v-startPos="[props.map?.startPos?.positions[spawnPoint.spawnPoint], mapWidthElmos, mapHeightElmos]"
                        v-setPlayerColor="rgbColors[sideIndex]"
                        class="start-pos"
                    >
                        <div class="start-pos-tooltip">
                            <span>{{ spawnPoint.spawnPoint }}</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        <div v-else class="background">
            <div class="background" :style="`background-image: url('${mapTextureUrl}')`"></div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { BattleOptions, StartPosType } from "@main/game/battle/battle-types";
import { MapData } from "@main/content/maps/map-data";
import { useImageBlobUrlCache } from "@renderer/composables/useImageBlobUrlCache";
import vSetPlayerColor from "@renderer/directives/vSetPlayerColor";
import vStartBox from "@renderer/directives/vStartBox";
import vStartPos from "@renderer/directives/vStartPos";
import { StartBox } from "tachyon-protocol/types";
import { computed, defineComponent } from "vue";
import defaultMiniMap from "/src/renderer/assets/images/default-minimap.png?url";
import { getCurrentArrangement, getCurrentStartBoxes } from "@renderer/utils/battle-map-options";
import { tessellateRing } from "@renderer/utils/spline-tessellation";
import { hasPolygon, polyToStartBox, StartboxArrangement } from "@shared/startbox-modoptions";

defineComponent({
    directives: {
        startBox: vStartBox,
        startPos: vStartPos,
        setPlayerColor: vSetPlayerColor,
    },
});

const { get } = useImageBlobUrlCache();
const props = defineProps<{
    map?: MapData;
    mapOptions: BattleOptions["mapOptions"];
    arrangement?: StartboxArrangement;
    // The preview may be given less height than width, and the map then fits whichever side is the shorter.
    shrinkable?: boolean;
}>();

const mapTextureUrl = computed(() => {
    if (!props.map?.images) {
        return defaultMiniMap;
    }
    return get(props.map.springName, props.map.imagesBlob?.preview) ?? defaultMiniMap;
});

const arrangement = computed(() => props.arrangement ?? getCurrentArrangement(props.map, props.mapOptions));
const boxes = computed<StartBox[]>(() =>
    props.arrangement
        ? props.arrangement.startboxes.map((box) => polyToStartBox(box.poly))
        : getCurrentStartBoxes(props.map, props.mapOptions).map((box) => ({ ...box }))
);
const mapWidthElmos = computed(() => (props.map?.mapWidth ? props.map.mapWidth * 512 : null));
const mapHeightElmos = computed(() => (props.map?.mapHeight ? props.map.mapHeight * 512 : null));

const polygonMode = computed(() => !!arrangement.value && hasPolygon(arrangement.value));

// Labels sit where the game puts a team's default start point: the mean of the anchors.
const polygonOverlays = computed(() => {
    if (!polygonMode.value || !arrangement.value) return [];

    return arrangement.value.startboxes.map(({ poly }, index) => {
        const ring =
            poly.length === 2 ? [poly[0], { x: poly[1].x, y: poly[0].y }, poly[1], { x: poly[0].x, y: poly[1].y }] : tessellateRing(poly);

        return {
            index,
            path: `M ${ring.map((p) => `${p.x} ${p.y}`).join(" L ")} Z`,
            labelX: poly.reduce((sum, p) => sum + p.x, 0) / poly.length,
            labelY: poly.reduce((sum, p) => sum + p.y, 0) / poly.length,
        };
    });
});

const aspectRatioDrivenStyle = computed(() => {
    if (!props.map?.mapWidth || !props.map?.mapHeight) {
        return;
    }
    const aspectRatio = `${props.map.mapWidth} / ${props.map.mapHeight}`;
    // The stylesheet sizes it from the map's shape, its width over its height.
    if (props.shrinkable) return { "--map-shape": String(props.map.mapWidth / props.map.mapHeight), aspectRatio };
    return props.map.mapWidth / props.map.mapHeight > 1
        ? { width: "100%", height: "auto", maxHeight: "100%", aspectRatio }
        : { width: "auto", height: "100%", maxWidth: "100%", aspectRatio };
});

const rgbColors = [
    { r: 255, g: 0, b: 0 },
    { r: 0, g: 0, b: 255 },
    { r: 0, g: 255, b: 0 },
    { r: 255, g: 255, b: 0 },
    { r: 255, g: 0, b: 255 },
    { r: 0, g: 255, b: 255 },
];
</script>

<style lang="scss" scoped>
.map-container {
    flex-shrink: 0;
    aspect-ratio: 1;
    overflow: hidden;
    display: grid;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--line-subtle);
    background-color: var(--scrim-2);
    // Square while there is room. Where the layout around it gives it less height, it is measured as it stands, so
    // that the map inside can be sized against both its sides.
    &.shrinkable {
        container-type: size;
        // As wide as the preview, or as wide as its height allows the map's shape, whichever is the less.
        .map {
            width: min(100cqw, 100cqh * var(--map-shape));
            height: auto;
        }
    }
}

.map {
    position: relative;
    flex: none;
    object-fit: contain;
    max-width: 100%;
    max-height: 100%;
    overflow: hidden;
    display: flex;
    justify-content: center;
    align-items: center;
    overflow: hidden;
    img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: fill;
    }
}
.background {
    width: 100%;
    height: 100%;
    background-size: cover;
    background-repeat: no-repeat;
    background-position: center;
}

.boxes {
    position: absolute;
    width: 100%;
    height: 100%;
}

// A start box or polygon is a tint of its outline colour over the map. The tint is mixed with transparent here because
// a theme may make the surface tokens opaque, and the map has to show through whatever a theme sets.
.box {
    position: absolute;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 2px dashed var(--text-primary);
    background-color: color-mix(in srgb, var(--text-primary) 10%, transparent);
    pointer-events: none;
    color: var(--text-primary);
    font-size: var(--font-size-24);
}

.polygon-overlay {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    z-index: 1;
    pointer-events: none;
    path {
        fill: color-mix(in srgb, var(--text-primary) 10%, transparent);
        stroke: var(--text-primary);
    }
}

.polygon-labels {
    position: absolute;
    width: 100%;
    height: 100%;
    z-index: 1;
    pointer-events: none;
    span {
        position: absolute;
        transform: translate(-50%, -50%);
        color: var(--text-primary);
        font-size: var(--font-size-24);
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
        color: var(--text-primary);
        box-shadow:
            0 0 15px var(--highlight-3),
            0 0 25px var(--highlight-3);
        background-color: var(--surface-2);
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
