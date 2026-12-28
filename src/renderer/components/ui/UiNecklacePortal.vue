<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
A portal in the ring of the necklace's mark, while the view behind goes through faster-than-light: a tube, looked down
from its mouth. One texture lines it several times over, each lining at its own pace, and light is where they meet. It
is fierce at the rim, is drawn down the tube away from it, and is lost in the dark in the middle.

It is wider than the ring is inside and thins away under it, so there is no edge to be seen. It has to lie over the
planet, which is over the mark, so the mark's own shape is cut out of it. The planet is still faintly seen through it.

It comes up and goes with the rush of the view, runs as fast as that, and stays the size it is. Without the texture it
is only dark. Where the system asks for less motion, it stands still.
-->

<template>
    <canvas
        ref="canvas"
        class="necklace-portal"
        :style="{ opacity: strength, '--_mark': `url(${JSON.stringify(mark)})` }"
        aria-hidden="true"
    ></canvas>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, useTemplateRef } from "vue";

const props = defineProps<{
    /** How hard the view rushes, 0 to 1. */
    rush: number;
    /** The URL of the picture of the mark it is in. */
    mark: string;
    /** The URL of the texture that lines it: light on black, and repeating. */
    light?: string;
}>();

const canvas = useTemplateRef("canvas");

/** The rush at which it begins to show, and at which it is all there. */
const SHOWS = { from: 0.12, all: 0.55 };
const smooth = (from: number, to: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
    return t * t * (3 - 2 * t);
};
const strength = computed(() => smooth(SHOWS.from, SHOWS.all, props.rush));

/** It is drawn at this many points to a pixel of the page, whatever the screen has, and at most this often, in ms. */
const FINE = 2;
const EVERY = 15;
/** The texture is read at this many points across. */
const GRAIN = 256;
/**
 * The linings, in pairs that are seen where both are bright: how many times the texture goes round, how much of it goes
 * down the tube for each time the way to the middle shrinks by e, how fast it is drawn in, in textures a second, and
 * how fast it goes round.
 */
const LININGS = [
    { round: 1, down: 0.12, pull: 0.5, twist: 0.05 },
    { round: 2, down: 0.17, pull: 0.85, twist: -0.07 },
    { round: 2, down: 0.09, pull: 0.65, twist: -0.03 },
    { round: 4, down: 0.2, pull: 1.3, twist: 0.05 },
];
/** Stretches of the rim surge and die away: how many there are room for, how fast they change, and how strong they are. */
const SURGE = { round: 1, pace: 0.23, least: 0.45, most: 3.2 };
/** How bright the crossings are, and how much of the light at the very rim is there whatever the linings do. */
const GAIN = 11;
const RIM = 0.55;
/** Where the mouth of the tube is on the way out to the edge, as wide as the ring is inside, and where it begins to thin away. */
const MOUTH = 0.8;
const THINS = 0.62;
/** How much of what is behind it is covered: in the dark of it, and where its light is strongest. */
const COVERS = { dark: 0.7, light: 0.92 };

/** How bright the texture is at each of its points, 0 to 1. */
async function readTexture(url: string): Promise<Float32Array> {
    const picture = await createImageBitmap(await (await fetch(url)).blob(), {
        resizeWidth: GRAIN,
        resizeHeight: GRAIN,
        resizeQuality: "high",
    });
    const pen = new OffscreenCanvas(GRAIN, GRAIN).getContext("2d")!;
    pen.drawImage(picture, 0, 0);
    picture.close();
    const { data } = pen.getImageData(0, 0, GRAIN, GRAIN);
    return Float32Array.from({ length: GRAIN * GRAIN }, (_, i) => data[i * 4] / 255);
}

/** The texture at a point, in textures. It repeats. */
function sample(texture: Float32Array, across: number, along: number): number {
    const x = (across - Math.floor(across)) * GRAIN;
    const y = (along - Math.floor(along)) * GRAIN;
    const [x0, y0] = [x | 0, y | 0];
    const [fx, fy] = [x - x0, y - y0];
    const [left, right] = [x0 % GRAIN, (x0 + 1) % GRAIN];
    const [top, bottom] = [(y0 % GRAIN) * GRAIN, ((y0 + 1) % GRAIN) * GRAIN];
    return (
        (texture[top + left] * (1 - fx) + texture[top + right] * fx) * (1 - fy) +
        (texture[bottom + left] * (1 - fx) + texture[bottom + right] * fx) * fy
    );
}

/** A colour of the theme's as red, green and blue, and white where it has none. */
function colourOf(element: HTMLElement, token: string): number[] {
    const pen = new OffscreenCanvas(1, 1).getContext("2d")!;
    pen.fillStyle = getComputedStyle(element).getPropertyValue(token).trim() || "#fff";
    pen.fillRect(0, 0, 1, 1);
    const [red, green, blue, there] = pen.getImageData(0, 0, 1, 1).data;
    return there ? [red, green, blue] : [255, 255, 255];
}

let frame = 0;
let gone = false;
let observer: ResizeObserver | undefined;

onMounted(async () => {
    const element = canvas.value!;
    const pen = element.getContext?.("2d");
    if (!pen) return;
    const texture = props.light ? await readTexture(props.light).catch(() => undefined) : undefined;
    if (gone) return;
    const still = !texture || matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Nothing is drawn until the canvas is laid out. Mounted out of the page, as in a view kept for later while another
    // is shown, it has no size and no theme to read its colours from; it is set up once it is in, and again if its size
    // changes.
    let draw: ((time: number) => void) | undefined;
    const setUp = () => {
        if (!element.clientWidth) return;
        const size = Math.max(2, Math.round(element.clientWidth * FINE));
        if (draw && element.width === size) return;
        element.width = element.height = size;
        draw = drawing(size);
        if (still) draw(0);
    };
    observer = new ResizeObserver(setUp);
    observer.observe(element);
    setUp();
    if (still) return;
    let time = Math.random() * 100;
    let last: number | undefined;
    const step = (now: number) => {
        frame = requestAnimationFrame(step);
        if (last !== undefined && now - last < EVERY) return;
        time += (Math.min(50, now - (last ?? now)) / 1000) * (0.35 + 0.65 * props.rush);
        last = now;
        if (draw && strength.value > 0) draw(time);
    };
    frame = requestAnimationFrame(step);

    /** What draws it at a moment, on a canvas `size` points across. */
    function drawing(size: number): (time: number) => void {
        const image = pen!.createImageData(size, size);
        const hot = colourOf(element, "--necklace-portal-light");
        const deep = colourOf(element, "--necklace-portal-deep");
        // What stays the same at each point: which it is, its way round and down the tube, how far out it is, its cover.
        const points: { at: number; round: number; down: number; out: number; cover: number }[] = [];
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const [dx, dy] = [((x + 0.5) / size) * 2 - 1, ((y + 0.5) / size) * 2 - 1];
                const out = Math.hypot(dx, dy);
                if (out < 1)
                    points.push({
                        at: (y * size + x) * 4,
                        round: Math.atan2(dy, dx) / (2 * Math.PI),
                        down: Math.log(Math.max(out, 0.02)),
                        out: Math.min(1, out / MOUTH),
                        cover: 1 - smooth(THINS, 1, out),
                    });
            }
        }

        return (time: number) => {
            for (const { at: start, round, down, out, cover } of points) {
                let light = 0;
                if (texture && out > 0.15) {
                    const at = (lining: (typeof LININGS)[number]) =>
                        sample(texture, round * lining.round + time * lining.twist, down * lining.down + time * lining.pull);
                    const surge = SURGE.least + SURGE.most * sample(texture, round * SURGE.round, time * SURGE.pace);
                    const crossings = (at(LININGS[0]) * at(LININGS[1]) + at(LININGS[2]) * at(LININGS[3])) ** 1.15 * GAIN * surge;
                    light = crossings * smooth(0.2, 1, out) ** 1.5 + RIM * (0.5 + crossings) * smooth(0.82, 0.95, out);
                }
                // From the deep colour, through the light's own, to white where it is fiercest.
                const heat = smooth(0.15, 0.9, light) * smooth(0.35, 0.85, out);
                const white = smooth(0.8, 2, light);
                const level = Math.min(1, light);
                for (let k = 0; k < 3; k++) {
                    const colour = deep[k] + (hot[k] - deep[k]) * heat;
                    image.data[start + k] = (colour + (255 - colour) * white) * level;
                }
                image.data[start + 3] = 255 * cover * (COVERS.dark + (COVERS.light - COVERS.dark) * level);
            }
            pen!.putImageData(image, 0, 0);
        };
    }
});
onBeforeUnmount(() => {
    gone = true;
    cancelAnimationFrame(frame);
    observer?.disconnect();
});
</script>

<style lang="scss" scoped>
.necklace-portal {
    position: absolute;
    left: 50%;
    top: var(--necklace-track-top);
    width: calc(var(--_mark-width) * var(--necklace-portal-share));
    aspect-ratio: 1;
    translate: -50% -50%;
    mask:
        linear-gradient(#000, #000),
        var(--_mark) center / var(--_mark-width) auto no-repeat;
    mask-composite: exclude;
    pointer-events: none;
}
</style>
