<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The kit's button: neutral, action, cancel and tertiary; large and small; default, hover, active (pressed, or a toggle
that is on), disabled, and progress on neutral. Structure only; every value is a token. The rules pick tokens by type,
size and state and hand them to the layers through private custom properties (`--_…`). The layers are stacked in the
design's order, because several of them blend with what is beneath.
-->

<template>
    <button
        class="ui-button"
        :class="[`is-${type}`, `is-${size}`, { 'is-active': active, 'is-hover': hover, 'is-progress': showProgress }]"
        :style="showProgress ? { '--progress': amount } : undefined"
        :disabled="disabled"
        type="button"
    >
        <span class="base" aria-hidden="true"></span>
        <span class="wash" aria-hidden="true"></span>
        <span class="sheen" aria-hidden="true"></span>
        <span class="tint" aria-hidden="true"></span>
        <span class="glow" aria-hidden="true"></span>
        <span class="ring" aria-hidden="true"></span>
        <span class="ring-inner" aria-hidden="true"></span>
        <span class="edge" aria-hidden="true"></span>
        <span v-if="showProgress" class="progress" aria-hidden="true">
            <span class="progress-fill"></span>
            <span v-if="showEdge" class="progress-edge"></span>
        </span>
        <span class="label"><slot /></span>
        <span class="lightbar" aria-hidden="true"></span>
    </button>
</template>

<script lang="ts" setup>
import { computed } from "vue";

const props = withDefaults(
    defineProps<{
        type?: "neutral" | "action" | "cancel" | "tertiary";
        size?: "large" | "small";
        disabled?: boolean;
        /** The Active look while not pressed: a toggle that is on. Pressing shows it anyway. */
        active?: boolean;
        /** Neutral only: how far the button has filled, 0 to 1. Leave it out for an ordinary button. */
        progress?: number;
        /** Show the hover look without a pointer. */
        hover?: boolean;
    }>(),
    { type: "neutral", size: "large", disabled: false, active: false, progress: undefined, hover: false }
);

const showProgress = computed(() => props.type === "neutral" && props.progress !== undefined);
const amount = computed(() => Math.min(1, Math.max(0, props.progress ?? 0)));
// The edge marks where the fill stops, so an empty or full button has none.
const showEdge = computed(() => amount.value > 0 && amount.value < 1);
</script>

<style lang="scss" scoped>
/* ---- Structure ---- */

.ui-button {
    /* What each layer shows. Every type, size and state below sets some of these, always from a token. */
    --_base: none;
    --_base-color: transparent;
    --_wash: none;
    --_wash-blend: normal;
    --_sheen: none;
    --_sheen-blend: normal;
    --_tint: transparent;
    --_glow: none;
    --_shadow: none;
    --_ring-outer: transparent;
    --_ring-inner: transparent;
    --_edge-width: 0px;
    --_edge-color: transparent;
    --_edge-image: none;
    --_lightbar: none;
    --_label: inherit;
    --_label-stroke: 0px;
    --_label-stroke-color: transparent;
    --_label-shadow: none;

    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--_gap);
    /* The outer stroke is drawn by .edge, not by a border, so it is added to the padding to keep the design's sizes:
       a stroked button is larger than a ringed one by its stroke. */
    padding: calc(var(--_pad-y) + var(--_edge-width)) calc(var(--_pad-x) + var(--_edge-width));
    margin: 0;
    border: 0;
    border-radius: var(--button-radius);
    background: none;
    box-shadow: var(--_shadow);
    color: var(--_label);
    cursor: pointer;
    transition-property: box-shadow, color;
    transition-duration: var(--motion-press-duration);
    transition-timing-function: var(--motion-press-easing);
}

.ui-button:disabled {
    opacity: var(--button-disabled-opacity);
    cursor: default;
}

.ui-button.is-progress {
    cursor: default;
}

/* Every layer covers the whole button and takes no pointer events. Later layers paint over earlier ones. */
.base,
.wash,
.sheen,
.tint,
.glow,
.ring,
.ring-inner,
.edge,
.progress,
.lightbar {
    position: absolute;
    inset: 0;
    pointer-events: none;
    border-radius: inherit;
}

.base {
    background-image: var(--_base);
    background-color: var(--_base-color);
    transition: background-color var(--motion-press-duration) var(--motion-press-easing);
}

/* The wash and sheen blend with what is beneath them, including what is behind the button where there is no base. */
.wash {
    background-image: var(--_wash);
    mix-blend-mode: var(--_wash-blend);
}

.sheen {
    background-image: var(--_sheen);
    mix-blend-mode: var(--_sheen-blend);
}

.tint {
    background-color: var(--_tint);
    transition: background-color var(--motion-press-duration) var(--motion-press-easing);
}

.glow {
    box-shadow: var(--_glow);
}

/* Neutral and tertiary are drawn with two rings rather than a stroke: one outside, one inside it. */
.ring {
    border: var(--button-ring-width) solid var(--_ring-outer);
}

.ring-inner {
    inset: var(--button-ring-width);
    border: var(--button-ring-width) solid var(--_ring-inner);
}

.ring,
.ring-inner,
.edge {
    transition: border-color var(--motion-press-duration) var(--motion-press-easing);
}

.edge {
    border-style: solid;
    border-width: var(--_edge-width);
    border-color: var(--_edge-color);
    border-image-source: var(--_edge-image);
    border-image-slice: 1;
}

.progress {
    overflow: hidden;
}

.progress-fill {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: calc(var(--progress) * 100%);
    background: var(--button-progress-fill);
    box-shadow: var(--button-progress-glow);
}

.progress-edge {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(var(--progress) * 100%);
    width: var(--button-progress-edge-width);
    background: var(--button-progress-edge);
}

.label {
    position: relative;
    font-family: var(--_label-family);
    font-size: var(--_label-size);
    font-weight: var(--_label-weight);
    line-height: var(--_label-line);
    letter-spacing: var(--_label-tracking);
    text-transform: var(--button-label-case);
    white-space: nowrap;
    /* The design strokes the label outside the letters. A CSS stroke is centred, so it is drawn first and the letters
       over it, leaving only the outer half showing. The stroke tokens are twice the design's widths for that reason. */
    -webkit-text-stroke: var(--_label-stroke) var(--_label-stroke-color);
    paint-order: stroke fill;
    text-shadow: var(--_label-shadow);
}

.lightbar {
    inset: auto var(--button-lightbar-inset-x) var(--button-lightbar-inset-bottom);
    height: var(--button-lightbar-height);
    background-image: var(--_lightbar);
    filter: blur(var(--button-lightbar-blur));
}

@media (prefers-reduced-motion: reduce) {
    .ui-button,
    .base,
    .tint,
    .ring,
    .ring-inner,
    .edge {
        transition: none;
    }
}

/* ---- Sizes ---- */

.ui-button.is-large {
    --_pad-x: var(--button-large-pad-x);
    --_pad-y: var(--button-large-pad-y);
    --_gap: var(--button-large-gap);
    --_label-family: var(--button-large-label-family);
    --_label-size: var(--button-large-label-size);
    --_label-weight: var(--button-large-label-weight);
    --_label-line: var(--button-large-label-line);
    --_label-tracking: var(--button-large-label-tracking);
}

.ui-button.is-small {
    --_pad-x: var(--button-small-pad-x);
    --_pad-y: var(--button-small-pad-y);
    --_gap: var(--button-small-gap);
    --_label-family: var(--button-small-label-family);
    --_label-size: var(--button-small-label-size);
    --_label-weight: var(--button-small-label-weight);
    --_label-line: var(--button-small-label-line);
    --_label-tracking: var(--button-small-label-tracking);
}

/*
States. Hover and active are written as `:is(:hover, .is-hover)` and `:is(:active, .is-active)` so that they can be
forced; both skip disabled and progress buttons. Active comes after hover, so a pressed button under the pointer
looks pressed.
*/

/* ---- Neutral and tertiary ----
Both are built the same way. The size rules only choose which token each state will use, so that the state rules
below can be size-free and all of equal weight: then a pressed button under the pointer shows Active, not Hover. */

.ui-button.is-neutral.is-large {
    --_fill: var(--button-neutral-fill-large);
    --_fill-hover: var(--button-neutral-fill-hover-large);
    --_fill-disabled: var(--button-neutral-fill-disabled-large);
    --_edge-image-disabled: var(--button-neutral-edge-disabled-large);
    --_edge-color-disabled: transparent;
    --_fill-progress: var(--button-neutral-fill-progress-large);
    --_edge-image-progress: var(--button-neutral-edge-progress-large);
    --_edge-color-progress: transparent;
}

.ui-button.is-neutral.is-small {
    --_fill: var(--button-neutral-fill-small);
    --_fill-hover: var(--button-neutral-fill-hover-small);
    --_fill-disabled: var(--button-neutral-fill-disabled-small);
    --_edge-image-disabled: none;
    --_edge-color-disabled: var(--button-neutral-edge-disabled-small);
    --_fill-progress: var(--button-neutral-fill-progress-small);
    --_edge-image-progress: none;
    --_edge-color-progress: var(--button-neutral-edge-progress-small);
}

.ui-button.is-tertiary.is-large {
    --_fill: var(--button-tertiary-fill-large);
    --_fill-hover: var(--button-tertiary-fill-hover-large);
    --_fill-disabled: var(--button-tertiary-fill-disabled-large);
    --_edge-image-disabled: var(--button-tertiary-edge-disabled-large);
    --_edge-color-disabled: transparent;
}

.ui-button.is-tertiary.is-small {
    --_fill: var(--button-tertiary-fill-small);
    --_fill-hover: var(--button-tertiary-fill-hover-small);
    --_fill-disabled: var(--button-tertiary-fill-disabled-small);
    --_edge-image-disabled: none;
    --_edge-color-disabled: var(--button-tertiary-edge-disabled-small);
}

.ui-button.is-neutral {
    --_base: var(--_fill);
    --_ring-outer: var(--button-neutral-ring-outer);
    --_ring-inner: var(--button-neutral-ring-inner);
    --_label: var(--button-neutral-label);
    --_label-stroke: var(--button-label-stroke-ring);
    --_label-stroke-color: var(--button-label-stroke-ring-color);
    --_label-shadow: var(--button-label-shadow-ring);
}

.ui-button.is-neutral:is(:hover, .is-hover):not(:disabled, .is-progress) {
    --_base: var(--_fill-hover);
    --_ring-outer: var(--button-neutral-ring-outer-hover);
    --_ring-inner: var(--button-neutral-ring-inner-hover);
    --_label: var(--button-neutral-label-hover);
}

.ui-button.is-neutral:is(:active, .is-active):not(:disabled, .is-progress) {
    --_base: var(--button-neutral-fill-active);
    --_wash: var(--button-neutral-glow-active);
    --_wash-blend: var(--button-neutral-glow-blend);
    --_sheen: var(--button-neutral-glow-2-active);
    --_sheen-blend: var(--button-neutral-glow-blend);
    --_ring-outer: var(--button-neutral-ring-outer-active);
    --_ring-inner: var(--button-neutral-ring-inner-active);
    --_label: var(--button-neutral-label-active);
    --_lightbar: var(--button-neutral-lightbar);
}

.ui-button.is-tertiary {
    --_base: var(--_fill);
    --_ring-outer: var(--button-tertiary-ring-outer);
    --_ring-inner: var(--button-tertiary-ring-inner);
    --_label: var(--button-tertiary-label);
    --_label-stroke: var(--button-label-stroke-ring);
    --_label-stroke-color: var(--button-label-stroke-ring-color);
    --_label-shadow: var(--button-label-shadow-ring);
}

.ui-button.is-tertiary:is(:hover, .is-hover):not(:disabled) {
    --_base: var(--_fill-hover);
    --_ring-outer: var(--button-tertiary-ring-outer-hover);
    --_ring-inner: var(--button-tertiary-ring-inner-hover);
    --_label: var(--button-tertiary-label-hover);
}

.ui-button.is-tertiary:is(:active, .is-active):not(:disabled) {
    --_base: var(--button-tertiary-fill-active);
    --_wash: var(--button-tertiary-glow-active);
    --_wash-blend: var(--button-tertiary-glow-blend);
    --_sheen: var(--button-tertiary-glow-2-active);
    --_sheen-blend: var(--button-tertiary-glow-blend);
    --_ring-outer: var(--button-tertiary-ring-outer-active);
    --_ring-inner: var(--button-tertiary-ring-inner-active);
    --_label: var(--button-tertiary-label-active);
    --_lightbar: var(--button-tertiary-lightbar);
}

/* Disabled and progress: no rings, a plain label, and a real stroke. */
.ui-button:is(.is-neutral, .is-tertiary):is(:disabled, .is-progress) {
    --_ring-outer: transparent;
    --_ring-inner: transparent;
    --_label-stroke: 0px;
    --_label-shadow: none;
    --_edge-width: var(--button-edge-width);
}

.ui-button:is(.is-neutral, .is-tertiary):disabled {
    --_base: var(--_fill-disabled);
    --_edge-image: var(--_edge-image-disabled);
    --_edge-color: var(--_edge-color-disabled);
}

.ui-button.is-neutral.is-progress:not(:disabled) {
    --_base: var(--_fill-progress);
    --_edge-image: var(--_edge-image-progress);
    --_edge-color: var(--_edge-color-progress);
}

/* ---- Action ---- */

.ui-button.is-action {
    --_base-color: var(--button-action-base);
    --_wash-blend: var(--button-action-wash-blend);
    --_sheen: var(--button-action-sheen);
    --_sheen-blend: var(--button-action-sheen-blend);
    --_edge-width: var(--button-edge-width);
    --_label: var(--button-action-label);
    --_label-stroke-color: var(--button-action-label-stroke-color);
}

.ui-button.is-action.is-large {
    --_wash: var(--button-action-wash-large);
    --_edge-image: var(--button-action-edge-large);
    --_glow: var(--button-action-glow-inset-large);
    --_label-stroke: var(--button-action-label-stroke-large);
}

.ui-button.is-action.is-small {
    --_wash: var(--button-action-wash-small);
    --_edge-image: var(--button-action-edge-small);
    --_glow: var(--button-action-glow-inset-small);
    --_label-stroke: var(--button-action-label-stroke-small);
    --_shadow: var(--button-action-drop);
}

.ui-button.is-action:disabled {
    --_shadow: var(--button-action-drop);
}

.ui-button.is-action:is(:hover, .is-hover, :active, .is-active):not(:disabled) {
    --_base-color: transparent;
    --_tint: var(--button-action-tint-hover);
}

.ui-button.is-action.is-large:is(:hover, .is-hover, :active, .is-active):not(:disabled) {
    --_wash: var(--button-action-wash-hover-large);
    --_shadow: var(--button-action-glow-outer-large);
}

.ui-button.is-action.is-small:is(:hover, .is-hover, :active, .is-active):not(:disabled) {
    --_wash: var(--button-action-wash-hover-small);
    --_shadow: var(--button-action-glow-outer-small);
}

.ui-button.is-action:is(:active, .is-active):not(:disabled) {
    --_tint: var(--button-action-tint-active);
    --_label: var(--button-action-label-active);
    --_label-stroke: 0px;
}

/* ---- Cancel ---- */

.ui-button.is-cancel {
    --_base-color: var(--button-cancel-fill);
    --_edge-width: var(--button-edge-width);
    --_edge-color: var(--button-cancel-edge);
    --_label: var(--button-cancel-label);
}

.ui-button.is-cancel:is(:hover, .is-hover):not(:disabled) {
    --_base-color: var(--button-cancel-fill-hover);
    --_edge-color: var(--button-cancel-edge-hover);
    --_label: var(--button-cancel-label-hover);
}

.ui-button.is-cancel:is(:active, .is-active):not(:disabled) {
    --_base-color: var(--button-cancel-fill-active);
    --_edge-color: var(--button-cancel-edge-active);
    --_edge-width: var(--button-cancel-edge-width-active);
    --_label: var(--button-cancel-label-active);
}
</style>
