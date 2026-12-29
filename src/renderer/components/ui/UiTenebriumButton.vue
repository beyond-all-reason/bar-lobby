<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The kit's Tenebrium button, only for the actions that start a game: large and small; default, hover, pressed and
disabled. Structure only; every value is a token. The layers are stacked in the design's order, because each blends
with what is beneath it:

    base      fill, edge and rim
    smoke     three copies of one texture, each drifting one tile per loop
    burn      the same texture, turning and growing, keeping the middle quiet for the label
    flare     pressed only: two more texture layers, added together
    glow      hover and pressed: a wash with a vignette
    label, chevron (the pressed halo is the button's own shadow, outside the box)

The texture is art, so it comes from the branding pack (`textures/tenebrium-burn`), never from the repository. Without
it the smoke, burn and flare are not drawn and the button is a plain filled action button in the theme's colours.

The button is its own blending group (`isolation`) and clips its layers, so they blend with the base and never with
what is behind it. The smoke and burn sit directly in the button, not in a wrapper: a wrapper that fades or moves would
become its own group and they would stop blending with the base. The flare is the one wrapper, so it carries the blend
itself and its two layers add up inside it first, which comes to the same light.
-->

<template>
    <button
        class="ui-tenebrium-button"
        :class="[`is-${size}`, { 'is-square': square, 'is-active': active, 'is-hover': hover }]"
        :style="{ '--_phase': phase, '--_smoke-image': smoke, '--_burn-image': burn }"
        :disabled="disabled"
        type="button"
    >
        <span class="base" aria-hidden="true"></span>
        <template v-if="smoke">
            <span class="smoke-a" aria-hidden="true"></span>
            <span class="smoke-b" aria-hidden="true"></span>
            <span class="smoke-c" aria-hidden="true"></span>
            <span class="burn" aria-hidden="true"></span>
            <span class="flare" aria-hidden="true">
                <span class="flare-c"></span>
                <span class="flare-d"></span>
            </span>
        </template>
        <span class="glow" aria-hidden="true"></span>
        <!-- The label and chevron swell together on press: the label alone would run into the chevron. -->
        <span class="content">
            <span class="label"><slot /></span>
            <svg v-if="icon && !square" class="icon" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M6 4L10 8L6 12" />
            </svg>
        </span>
    </button>
</template>

<script lang="ts">
// Each button starts its loop at a different point, so two side by side never show the same smoke.
let made = 0;
</script>

<script lang="ts" setup>
import { computed } from "vue";
import { brandingLogic } from "@renderer/logic/branding";

const props = withDefaults(
    defineProps<{
        size?: "large" | "small";
        disabled?: boolean;
        /** The chevron after the label. */
        icon?: boolean;
        /** A square holding one glyph, as wide as it is high, with no chevron. */
        square?: boolean;
        /** The pressed look while not pressed: for a screen that holds it lit while the game starts. */
        active?: boolean;
        /** Show the hover look without a pointer. */
        hover?: boolean;
        /** Where in the loop this button starts, 0 to 1. Leave it out and each button takes its own. */
        phase?: number;
    }>(),
    { size: "large", disabled: false, icon: true, square: false, active: false, hover: false, phase: undefined }
);

const phase = props.phase ?? (made++ * 0.618034) % 1;

// The pack's textures as CSS images: the burn, and the smoke (which falls back to the burn). With no burn texture
// the textured layers are left out.
const asImage = (url?: string) => (url ? `url("${url}")` : undefined);
const burn = computed(() => asImage(brandingLogic.texture("tenebrium-burn")));
const smoke = computed(() => asImage(brandingLogic.texture("tenebrium-smoke") ?? brandingLogic.texture("tenebrium-burn")));
</script>

<style lang="scss" scoped>
/* ---- Structure ---- */

.ui-tenebrium-button {
    /* What the state-dependent layers show. The state rules below set these, always from a token. */
    --_base: var(--tenebrium-button-base);
    --_edge: var(--tenebrium-button-edge);
    --_glow-opacity: 0;
    --_glow-wash: var(--_glow-wash-size);
    --_glow-vignette: var(--tenebrium-button-glow-vignette);
    --_glow-rim: var(--tenebrium-button-glow-rim);
    --_halo: var(--tenebrium-button-halo);
    --_label-scale: 1;
    /* How fast the press effects move: slow going down, and fast coming up (set in the pressed rule). */
    --_press-time: var(--tenebrium-button-flare-out);

    position: relative;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: var(--_height);
    min-width: var(--_min-width);
    padding: 0 var(--_pad-x);
    margin: 0;
    border: 0;
    border-radius: var(--tenebrium-button-radius);
    background: none;
    color: var(--tenebrium-button-label);
    cursor: pointer;
    overflow: clip;
    isolation: isolate;
    box-shadow: var(--_halo);
    transition: box-shadow var(--_press-time) ease-out;
}

/* A disabled button keeps its box at full strength: the smoke and the label are dimmed, not the box. */
.ui-tenebrium-button:disabled {
    opacity: 1;
    cursor: default;
}

.base,
.smoke-a,
.smoke-b,
.smoke-c,
.burn,
.flare,
.flare-c,
.flare-d,
.glow {
    position: absolute;
    pointer-events: none;
}

.base,
.flare,
.glow {
    inset: 0;
    box-sizing: border-box;
    border-radius: inherit;
}

.base {
    border: var(--tenebrium-button-edge-width) solid var(--_edge);
    background-color: var(--_base);
    box-shadow: var(--tenebrium-button-rim);
    transition-property: background-color, border-color;
    transition-duration: var(--motion-press-duration);
    transition-timing-function: var(--motion-press-easing);
}

/* The smoke. Each layer is far larger than the button and turns about its own middle. */
.smoke-a,
.smoke-b,
.smoke-c,
.flare-c,
.flare-d {
    background-image: var(--_smoke-image);
    background-size: var(--tenebrium-button-smoke-tile) var(--tenebrium-button-smoke-tile);
}

.smoke-a,
.smoke-b,
.smoke-c {
    mix-blend-mode: var(--tenebrium-button-smoke-blend);
}

.smoke-a {
    inset: var(--tenebrium-button-smoke-a-box);
    animation: var(--tenebrium-button-smoke-a-motion);
}

.smoke-b {
    inset: var(--tenebrium-button-smoke-b-box);
    animation: var(--tenebrium-button-smoke-b-motion);
}

.smoke-c {
    inset: var(--tenebrium-button-smoke-c-box);
    animation: var(--tenebrium-button-smoke-c-motion);
}

.burn {
    top: var(--tenebrium-button-burn-centre-y);
    left: 50%;
    width: calc(100% + var(--tenebrium-button-burn-margin));
    aspect-ratio: 1;
    translate: -50% -50%;
    background-image: var(--_burn-image);
    background-size: var(--tenebrium-button-burn-tile) var(--tenebrium-button-burn-tile);
    mix-blend-mode: var(--tenebrium-button-burn-blend);
    opacity: var(--tenebrium-button-burn-opacity);
    animation: var(--tenebrium-button-burn-motion);
}

/* After the rules above, whose `animation` would otherwise reset it. Negative, so the loop is already under way. */
.smoke-a,
.smoke-b,
.smoke-c,
.burn {
    animation-delay: calc(var(--_phase) * var(--tenebrium-button-loop) * -1);
}

/* The flare is hidden, not just clear, until pressed, so its layers cost nothing to draw. It comes up fast and goes
   down slowly: one soft brightening per press. */
.flare {
    overflow: clip;
    mix-blend-mode: var(--tenebrium-button-flare-blend);
    opacity: 0;
    visibility: hidden;
    transition:
        opacity var(--tenebrium-button-flare-out) ease-out,
        visibility 0s linear var(--tenebrium-button-flare-out);
}

.flare-c {
    inset: var(--tenebrium-button-smoke-c-box);
    animation: var(--tenebrium-button-flare-c-motion);
}

.flare-d {
    inset: var(--tenebrium-button-flare-d-box);
    mix-blend-mode: var(--tenebrium-button-flare-blend);
    animation: var(--tenebrium-button-flare-d-motion);
}

.flare-c,
.flare-d {
    animation-delay: calc(var(--_phase) * var(--tenebrium-button-flare-loop) * -1);
}

.glow {
    border: var(--tenebrium-button-edge-width) solid var(--tenebrium-button-glow-edge);
    background-color: var(--tenebrium-button-glow-base);
    background-image: var(--_glow-vignette), var(--_glow-wash);
    background-blend-mode: var(--tenebrium-button-glow-vignette-blend), var(--tenebrium-button-glow-wash-blend);
    background-origin: border-box;
    box-shadow: var(--_glow-rim);
    mix-blend-mode: var(--tenebrium-button-glow-blend);
    opacity: var(--_glow-opacity);
    transition: opacity var(--motion-press-duration) var(--motion-press-easing);
}

.content {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: var(--tenebrium-button-gap);
    scale: var(--_label-scale);
    transition: scale var(--_press-time) ease-out;
}

.label {
    font-family: var(--_label-family);
    font-size: var(--_label-size);
    font-weight: var(--_label-weight);
    line-height: var(--_label-line);
    letter-spacing: var(--_label-tracking);
    text-transform: var(--button-label-case);
    white-space: nowrap;
}

.icon {
    flex: none;
    width: var(--_icon);
    height: var(--_icon);
    fill: none;
    stroke: currentColor;
    stroke-width: var(--tenebrium-button-icon-stroke);
    stroke-linecap: round;
    stroke-linejoin: round;
    filter: drop-shadow(var(--tenebrium-button-icon-shadow)) drop-shadow(var(--tenebrium-button-icon-shadow-2));
}

/* ---- Sizes: the label is the ordinary button's ---- */

.ui-tenebrium-button.is-large {
    --_height: var(--tenebrium-button-height-large);
    --_min-width: var(--tenebrium-button-min-width-large);
    --_pad-x: var(--tenebrium-button-pad-x-large);
    --_icon: var(--tenebrium-button-icon-large);
    --_glow-wash-size: var(--tenebrium-button-glow-wash-large);
    --_label-family: var(--button-large-label-family);
    --_label-size: var(--button-large-label-size);
    --_label-weight: var(--button-large-label-weight);
    --_label-line: var(--button-large-label-line);
    --_label-tracking: var(--button-large-label-tracking);
}

.ui-tenebrium-button.is-small {
    --_height: var(--tenebrium-button-height-small);
    --_min-width: var(--tenebrium-button-min-width-small);
    --_pad-x: var(--tenebrium-button-pad-x-small);
    --_icon: var(--tenebrium-button-icon-small);
    --_glow-wash-size: var(--tenebrium-button-glow-wash-small);
    --_label-family: var(--button-small-label-family);
    --_label-size: var(--button-small-label-size);
    --_label-weight: var(--button-small-label-weight);
    --_label-line: var(--button-small-label-line);
    --_label-tracking: var(--button-small-label-tracking);
}

.ui-tenebrium-button.is-square {
    width: var(--_height);
    min-width: 0;
    padding: 0;
}

/*
States. Hover and pressed are written as `:is(:hover, .is-hover)` and `:is(:active, .is-active)` so that they can be
forced. Pressed comes after hover, so a pressed button under the pointer looks pressed.
*/

.ui-tenebrium-button:is(:hover, .is-hover):not(:disabled) {
    --_base: var(--tenebrium-button-base-hover);
    --_edge: var(--tenebrium-button-edge-hover);
    --_glow-opacity: var(--tenebrium-button-glow-opacity);
}

.ui-tenebrium-button:is(:active, .is-active):not(:disabled) {
    --_base: var(--tenebrium-button-base-active);
    --_edge: var(--tenebrium-button-edge-active);
    --_glow-opacity: var(--tenebrium-button-glow-opacity);
    --_glow-wash: var(--tenebrium-button-glow-wash-active);
    --_glow-vignette: var(--tenebrium-button-glow-vignette-active);
    --_glow-rim: var(--tenebrium-button-glow-rim-active);
    --_halo: var(--tenebrium-button-halo-active);
    --_label-scale: var(--tenebrium-button-label-scale-active);
    --_press-time: var(--tenebrium-button-flare-in);
}

.ui-tenebrium-button:is(:active, .is-active):not(:disabled) .flare {
    opacity: var(--tenebrium-button-flare-opacity);
    visibility: visible;
    transition:
        opacity var(--tenebrium-button-flare-in) ease-out,
        visibility 0s;
}

/* Disabled: the smoke stands still and faint, and the third layer is not there. */
.ui-tenebrium-button:disabled :is(.smoke-a, .smoke-b, .burn) {
    animation: none;
}

.ui-tenebrium-button:disabled :is(.smoke-a, .smoke-b) {
    opacity: var(--tenebrium-button-smoke-opacity-disabled);
}

.ui-tenebrium-button:disabled .smoke-a {
    translate: var(--tenebrium-button-smoke-a-shift-disabled);
    rotate: var(--tenebrium-button-smoke-a-turn-disabled);
}

.ui-tenebrium-button:disabled .smoke-b {
    translate: var(--tenebrium-button-smoke-b-shift-disabled);
    rotate: var(--tenebrium-button-smoke-b-turn-disabled);
}

.ui-tenebrium-button:disabled .smoke-c {
    display: none;
}

.ui-tenebrium-button:disabled .burn {
    opacity: var(--tenebrium-button-burn-opacity-disabled);
}

.ui-tenebrium-button:disabled :is(.label, .icon) {
    opacity: var(--tenebrium-button-disabled-opacity);
}

/* Reduced motion: the smoke is there but still, states change at once, and the label does not swell. */
@media (prefers-reduced-motion: reduce) {
    .smoke-a,
    .smoke-b,
    .smoke-c,
    .burn,
    .flare-c,
    .flare-d {
        animation: none;
    }

    .ui-tenebrium-button,
    .base,
    .glow,
    .flare,
    .content,
    .ui-tenebrium-button:is(:active, .is-active):not(:disabled) .flare {
        transition: none;
    }

    .content {
        scale: none;
    }
}
</style>
