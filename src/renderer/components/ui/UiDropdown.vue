<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The closed control of a dropdown (difficulty, filters, sort, settings). States: default, hover, active (list open) and
disabled. No opened list is built here. It is the small neutral button with a chevron and an optional rank slot, and it
reads the neutral button's tokens for everything they share, so the two cannot drift apart; only its fill differs.
Structure only; every value is a token.
-->

<template>
    <button
        class="ui-dropdown"
        :class="{ 'is-active': active, 'is-hover': hover }"
        :disabled="disabled"
        type="button"
        aria-haspopup="listbox"
        :aria-expanded="active"
    >
        <span class="base" aria-hidden="true"></span>
        <span class="wash" aria-hidden="true"></span>
        <span class="sheen" aria-hidden="true"></span>
        <span class="ring" aria-hidden="true"></span>
        <span class="ring-inner" aria-hidden="true"></span>
        <span class="edge" aria-hidden="true"></span>
        <span class="label"><slot /></span>
        <span v-if="$slots.rank" class="rank"><slot name="rank" /></span>
        <svg class="chevron" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 6L8 10L12 6" />
        </svg>
        <span class="lightbar" aria-hidden="true"></span>
    </button>
</template>

<script lang="ts" setup>
withDefaults(
    defineProps<{
        disabled?: boolean;
        /** The list is open: the design's Active state. */
        active?: boolean;
        /** Show the hover look without a pointer. */
        hover?: boolean;
    }>(),
    { disabled: false, active: false, hover: false }
);
</script>

<style lang="scss" scoped>
.ui-dropdown {
    --_base: var(--dropdown-fill);
    --_wash: none;
    --_sheen: none;
    --_glow-blend: normal;
    --_ring-outer: var(--button-neutral-ring-outer);
    --_ring-inner: var(--button-neutral-ring-inner);
    --_edge-width: 0px;
    --_edge: transparent;
    --_lightbar: none;
    --_label: var(--button-neutral-label);
    --_label-stroke: var(--button-label-stroke-ring);
    --_label-shadow: var(--button-label-shadow-ring);
    --_chevron: var(--dropdown-chevron);
    /* Two drop shadows, so that the dark one can be doubled; the lift uses only the first. */
    --_chevron-shadow: var(--icon-shadow-lift);
    --_chevron-shadow-2: 0 0 0 transparent;

    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--dropdown-gap);
    /* The disabled edge is a real stroke and adds to the size, as on the button. */
    padding: calc(var(--button-small-pad-y) + var(--_edge-width)) calc(var(--button-small-pad-x) + var(--_edge-width));
    margin: 0;
    border: 0;
    border-radius: var(--button-radius);
    background: none;
    color: var(--_label);
    cursor: pointer;
    transition: color var(--motion-press-duration) var(--motion-press-easing);
}

.base,
.wash,
.sheen,
.ring,
.ring-inner,
.edge,
.lightbar {
    position: absolute;
    inset: 0;
    pointer-events: none;
    border-radius: inherit;
}

.base {
    background-image: var(--_base);
}

.wash {
    background-image: var(--_wash);
    mix-blend-mode: var(--_glow-blend);
}

.sheen {
    background-image: var(--_sheen);
    mix-blend-mode: var(--_glow-blend);
}

.ring {
    border: var(--button-ring-width) solid var(--_ring-outer);
}

.ring-inner {
    inset: var(--button-ring-width);
    border: var(--button-ring-width) solid var(--_ring-inner);
}

.edge {
    border: var(--_edge-width) solid var(--_edge);
}

.ring,
.ring-inner {
    transition: border-color var(--motion-press-duration) var(--motion-press-easing);
}

.label {
    position: relative;
    font-family: var(--button-small-label-family);
    font-size: var(--button-small-label-size);
    font-weight: var(--button-small-label-weight);
    line-height: var(--button-small-label-line);
    letter-spacing: var(--button-small-label-tracking);
    text-transform: var(--button-label-case);
    white-space: nowrap;
    /* An outside stroke, as on the button: centred, drawn under the letters. */
    -webkit-text-stroke: var(--_label-stroke) var(--button-label-stroke-ring-color);
    paint-order: stroke fill;
    text-shadow: var(--_label-shadow);
}

.rank {
    position: relative;
    display: flex;
}

.chevron {
    position: relative;
    flex: none;
    width: var(--icon-size);
    height: var(--icon-size);
    fill: none;
    stroke: var(--_chevron);
    stroke-width: var(--icon-stroke-width);
    stroke-linecap: round;
    stroke-linejoin: round;
    filter: drop-shadow(var(--_chevron-shadow)) drop-shadow(var(--_chevron-shadow-2));
    overflow: visible;
}

.lightbar {
    inset: auto var(--button-lightbar-inset-x) var(--button-lightbar-inset-bottom);
    height: var(--button-lightbar-height);
    background-image: var(--_lightbar);
    filter: blur(var(--button-lightbar-blur));
}

/* ---- States: hover and active are of equal weight, active last, so an open list under the pointer shows Active. ---- */

.ui-dropdown:is(:hover, .is-hover):not(:disabled) {
    --_base: var(--dropdown-fill-hover);
    --_ring-outer: var(--button-neutral-ring-outer-hover);
    --_ring-inner: var(--button-neutral-ring-inner-hover);
    --_label: var(--button-neutral-label-hover);
    --_chevron: var(--dropdown-chevron-hover);
}

.ui-dropdown:is(:active, .is-active):not(:disabled) {
    --_base: var(--button-neutral-fill-active);
    --_wash: var(--button-neutral-glow-active);
    --_sheen: var(--button-neutral-glow-2-active);
    --_glow-blend: var(--button-neutral-glow-blend);
    --_ring-outer: var(--button-neutral-ring-outer-active);
    --_ring-inner: var(--button-neutral-ring-inner-active);
    --_label: var(--button-neutral-label-active);
    --_chevron: var(--dropdown-chevron-active);
    --_lightbar: var(--button-neutral-lightbar);
}

/* Disabled is the small neutral button's disabled look: no rings, a plain label, a real stroke. */
.ui-dropdown:disabled {
    --_base: var(--button-neutral-fill-disabled-small);
    --_ring-outer: transparent;
    --_ring-inner: transparent;
    --_edge-width: var(--button-edge-width);
    --_edge: var(--button-neutral-edge-disabled-small);
    --_label-stroke: 0px;
    --_label-shadow: none;
    --_chevron: var(--dropdown-chevron-disabled);
    --_chevron-shadow: var(--icon-shadow-dark);
    --_chevron-shadow-2: var(--icon-shadow-dark-2);

    opacity: var(--button-disabled-opacity);
    cursor: default;
}

@media (prefers-reduced-motion: reduce) {
    .ui-dropdown,
    .ring,
    .ring-inner {
        transition: none;
    }
}
</style>
