<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The necklace's mark: a picture that frames the pearl on show. It lies over the thread and under the pearls, and takes no
clicks.

- As a ghost it shows where it would go: a faint picture of itself in the theme's one colour, with its glow held down.
- The theme can wash the picture with a tint and cast a coloured shadow from it. Where a texture is given for it, a
  glow can be lit behind it. Where the system asks for less motion, the glow stands still.
-->

<template>
    <span
        class="necklace-mark"
        :class="{ 'is-away': away, 'is-ghost': ghost, 'is-down': down }"
        :style="{ '--_at': place }"
        aria-hidden="true"
    >
        <span v-if="glow" class="glow" :class="{ 'is-lit': lit }" :style="{ '--_glow': asImage(glow) }">
            <svg class="filters">
                <filter id="necklace-glow-crossings" color-interpolation-filters="sRGB">
                    <feComponentTransfer result="crossings">
                        <feFuncA type="gamma" :amplitude="GLOW_GAIN" :exponent="GLOW_CONTRAST" />
                    </feComponentTransfer>
                    <feGaussianBlur in="crossings" :stdDeviation="GLOW_BLOOM" result="bloom" />
                    <feMerge>
                        <feMergeNode in="bloom" />
                        <feMergeNode in="crossings" />
                    </feMerge>
                </filter>
            </svg>
            <span class="crossings"
                ><span class="veil"><span class="veil"></span></span
            ></span>
        </span>
        <span class="mark" :class="{ 'is-dim': dim }" :style="{ '--_mark': asImage(picture) }">
            <img class="metal" :src="picture" alt="" draggable="false" @error="emit('failed')" />
            <span class="tint"></span>
        </span>
    </span>
</template>

<script lang="ts" setup>
defineProps<{
    /** The place of the pearl it marks, in pitches from the string's origin. */
    place: number;
    /** Its glow is up. */
    lit?: boolean;
    /** The URL of its picture. */
    picture: string;
    /** The URL of a greyscale texture for the glow: light where the texture is. */
    glow?: string;
    /** Its pearl is not open yet. */
    dim?: boolean;
    /** Its pearl is out of view. */
    away?: boolean;
    /** It only shows where the mark would go: faint, and in one colour. */
    ghost?: boolean;
    /** Its pearl is being pressed. */
    down?: boolean;
}>();

const emit = defineEmits<{ failed: [] }>();

const asImage = (url: string) => `url(${JSON.stringify(url)})`;

/** The glow's crossings: how far faint ones are held down, how much the rest are raised, and how far their light spreads. */
const GLOW_CONTRAST = 1.45;
const GLOW_GAIN = 3.2;
const GLOW_BLOOM = 3;
</script>

<style lang="scss" scoped>
/* A point on the thread, at the middle of the pearl it marks. */
.necklace-mark {
    position: absolute;
    left: var(--_origin);
    top: var(--necklace-track-top);
    translate: calc(var(--_at) * var(--necklace-pitch)) 0;
    pointer-events: none;
    user-select: none;
    transition: opacity var(--necklace-mark-in-duration) ease-out;
}

.necklace-mark.is-away {
    opacity: 0;
}

/* The picture is laid over that point, moved by its offset and turned about its own centre. */
.mark {
    position: absolute;
    width: var(--_mark-width);
    isolation: isolate;
    translate: calc(-50% + var(--necklace-mark-offset-x)) calc(-50% + var(--necklace-mark-offset-y));
    rotate: var(--necklace-mark-rotate);
    filter: drop-shadow(var(--necklace-mark-shadow)) drop-shadow(var(--necklace-mark-shadow-far));
}

.metal {
    display: block;
    width: 100%;
    filter: var(--necklace-mark-filter);
}

.is-dim .metal {
    filter: var(--necklace-mark-filter) brightness(var(--necklace-locked-brightness));
}

/* A wash of colour over the metal alone: it is cut to the picture's own outline. */
.tint {
    position: absolute;
    inset: 0;
    background: var(--necklace-mark-tint);
    mask: var(--_mark) center / 100% 100% no-repeat;
    mix-blend-mode: var(--necklace-mark-tint-blend);
}

.is-ghost {
    --necklace-mark-glow: var(--necklace-ghost-tint);
}

.is-ghost .mark {
    opacity: var(--necklace-ghost-opacity);
}

.is-ghost .tint {
    background: var(--necklace-ghost-tint);
}

.is-ghost .glow {
    transition-duration: var(--necklace-ghost-duration);
}

.is-ghost .glow.is-lit {
    opacity: var(--necklace-ghost-glow-opacity);
}

.mark {
    transition: scale var(--necklace-press-down-duration) ease-out;
}

.is-down .mark {
    scale: var(--necklace-press-scale);
}

/* The glow is light in one colour, seen through the texture twice over: one veil inside another, so there is light only
   where both let it through. They turn against each other, each about a point of its own away from the middle, so what
   shows is where they cross and never either one turning. Faint crossings are held down, strong ones raised and
   given a bloom. It is gone well before its edge. */
.glow {
    position: absolute;
    width: var(--necklace-mark-glow-size);
    height: var(--necklace-mark-glow-size);
    mask-image: var(--necklace-mark-glow-fade);
    translate: -50% -50%;
    opacity: 0;
    transition: opacity var(--necklace-mark-glow-out-duration) ease-out;
}

.glow.is-lit {
    opacity: 1;
    transition-duration: var(--necklace-mark-glow-duration);
}

.filters {
    position: absolute;
    width: 0;
    height: 0;
}

.crossings {
    position: absolute;
    inset: 0;
    filter: url("#necklace-glow-crossings");
}

.veil {
    position: absolute;
    // Past the glow on every side, so no edge of it comes into view as it turns.
    inset: -50%;
    mask: var(--_glow) center / var(--necklace-mark-glow-tile);
    mask-mode: luminance;
    transform-origin: 44% 57%;
    animation: veil-turn var(--necklace-mark-glow-turn) linear infinite;
}

.veil > .veil {
    background: var(--necklace-mark-glow);
    mask-size: var(--necklace-mark-glow-tile-inner);
    transform-origin: 57% 45%;
    // It is carried round by the outer one, so it has to turn back faster than that to turn the other way.
    animation: veil-turn var(--necklace-mark-glow-turn-inner) linear infinite reverse;
}

@keyframes veil-turn {
    to {
        rotate: 360deg;
    }
}

@media (prefers-reduced-motion: reduce) {
    .veil,
    .veil > .veil {
        animation: none;
    }
}
</style>
