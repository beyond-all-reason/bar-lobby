<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The campaign screens' canvas. A screen is laid out at the design's own size (--stage-width by --stage-height), its
frame, and everything is scaled to the window by one factor, so every part keeps its proportion to the design
whatever the window's size.

Where the window is not the design's shape, the frame is fitted inside it and centred, as the scene behind it fits
its shots, so what is drawn on the planet stays on the planet. The layer itself covers the whole window, and the room
left over round the frame is given as four lengths a part can move by to stand at the window's edge instead of the
frame's: --pin-left and --pin-top (out to the left and up, so negative), --pin-right and --pin-bottom. The bars along
the top and bottom, and what hangs from them, are pinned this way; what belongs to the planet is not.

The factor itself is given as --stage-scale, for a part that has to keep clear of something drawn at the window's own
scale: a length of the window divided by it is that length in the design's units.
-->

<template>
    <div ref="root" class="campaign-stage">
        <div class="layer" :style="layerStyle">
            <div ref="frame" class="frame">
                <slot />
            </div>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";

const root = ref<HTMLElement>();
const frame = ref<HTMLElement>();
const scale = ref(1);
// The room round the frame on each side, in the design's own units.
const room = reactive({ x: 0, y: 0 });
let observer: ResizeObserver | undefined;

// The frame's own size is the design's, from the tokens, so the numbers live in one place.
function measure() {
    if (!root.value || !frame.value || !frame.value.offsetWidth) return;
    const { clientWidth: w, clientHeight: h } = root.value;
    const { offsetWidth: dw, offsetHeight: dh } = frame.value;
    scale.value = Math.min(w / dw, h / dh);
    room.x = (w / scale.value - dw) / 2;
    room.y = (h / scale.value - dh) / 2;
}

const layerStyle = computed(() => ({
    transform: `scale(${scale.value})`,
    "--stage-scale": String(scale.value),
    "--stage-x": `${room.x}px`,
    "--stage-y": `${room.y}px`,
    "--pin-left": `${-room.x}px`,
    "--pin-right": `${room.x}px`,
    "--pin-top": `${-room.y}px`,
    "--pin-bottom": `${room.y}px`,
}));

onMounted(() => {
    measure();
    observer = new ResizeObserver(measure);
    observer.observe(root.value!);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<style lang="scss" scoped>
.campaign-stage {
    position: fixed;
    inset: 0;
    overflow: hidden;
}

// The whole window, in the design's units.
.layer {
    position: absolute;
    top: 0;
    left: 0;
    width: calc(var(--stage-width) + 2 * var(--stage-x));
    height: calc(var(--stage-height) + 2 * var(--stage-y));
    transform-origin: 0 0;
}

.frame {
    position: absolute;
    left: var(--stage-x);
    top: var(--stage-y);
    width: var(--stage-width);
    height: var(--stage-height);
}
</style>
