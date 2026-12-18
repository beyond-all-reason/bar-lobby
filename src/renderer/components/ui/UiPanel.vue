<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The background a piece of content sits on. Eight types: panel, glass, raised, strip, tooltip, deep, block and block
dark. The panel is the frame: the background layers fill it and the slot sits on top, with the panel padding.
Structure only; every value is a token. Each type picks its tokens into private custom properties (`--_…`).
-->

<template>
    <div class="ui-panel" :class="`is-${type}`">
        <span class="bg" aria-hidden="true"></span>
        <span class="rim-inner" aria-hidden="true"></span>
        <span class="rim" aria-hidden="true"></span>
        <div class="body"><slot /></div>
    </div>
</template>

<script lang="ts" setup>
withDefaults(
    defineProps<{
        type?: "panel" | "glass" | "raised" | "strip" | "tooltip" | "deep" | "block" | "block-dark";
    }>(),
    { type: "panel" }
);
</script>

<style lang="scss" scoped>
/* ---- Structure ---- */

.ui-panel {
    --_fill: none;
    --_base: transparent;
    --_blend: normal;
    --_opacity: 1;
    --_edge-width: 0px;
    --_edge: transparent;
    --_shadow: none;
    --_blur: none;
    --_rim-width: 0px;
    --_rim: transparent;
    --_rim-inner-width: 0px;
    --_rim-inner: transparent;

    position: relative;
    /* The blur sits on the panel itself, outside the background's opacity: an element with opacity below 1 can only
       blur what is inside it, and the point is to blur the scene behind. */
    backdrop-filter: var(--_blur);
    border-radius: var(--panel-radius);
}

/* The background layer: fill, edge and inner shadow, all under one opacity. */
.bg {
    position: absolute;
    inset: 0;
    border: var(--_edge-width) solid var(--_edge);
    background-image: var(--_fill);
    background-color: var(--_base);
    background-blend-mode: var(--_blend);
    /* The design lays the fill inside the edge. */
    background-clip: padding-box;
    box-shadow: var(--_shadow);
    opacity: var(--_opacity);
    border-radius: inherit;
}

/* Rims are drawn over the background at full opacity: the inner (wider) one first, then the outer. */
.rim-inner,
.rim {
    position: absolute;
    inset: 0;
    pointer-events: none;
    border-radius: inherit;
}

.rim-inner {
    border: var(--_rim-inner-width) solid var(--_rim-inner);
}

.rim {
    border: var(--_rim-width) solid var(--_rim);
}

.body {
    position: relative;
    height: 100%;
    padding: var(--panel-pad-y) var(--panel-pad-x);
}

/* ---- Types ---- */

.ui-panel.is-panel {
    --_fill: var(--panel-panel-fill);
    --_base: var(--panel-panel-base);
    --_blend: var(--panel-panel-blend);
    --_opacity: var(--panel-panel-opacity);
    --_edge-width: var(--panel-panel-edge-width);
    --_edge: var(--panel-panel-edge);
    --_rim-width: var(--panel-rim-width);
    --_rim: var(--panel-rim);
}

.ui-panel.is-glass {
    --_fill: var(--panel-glass-fill);
    --_base: var(--panel-glass-base);
    --_blend: var(--panel-glass-blend);
    --_opacity: var(--panel-glass-opacity);
    --_edge-width: var(--panel-glass-edge-width);
    --_edge: var(--panel-glass-edge);
    --_blur: blur(var(--panel-glass-blur));
    --_rim-width: var(--panel-rim-width);
    --_rim: var(--panel-rim);
}

.ui-panel.is-raised {
    --_fill: var(--panel-raised-fill);
    --_base: var(--panel-raised-base);
    --_blend: var(--panel-raised-blend);
    --_opacity: var(--panel-raised-opacity);
    --_blur: blur(var(--panel-raised-blur));
    --_rim-width: var(--panel-rim-width);
    --_rim: var(--panel-rim);
}

.ui-panel.is-strip {
    --_fill: var(--panel-strip-fill);
    --_edge-width: var(--panel-strip-edge-width);
    --_edge: var(--panel-strip-edge);
    --_shadow: var(--panel-strip-shadow);
    --_rim-width: var(--panel-rim-width);
    --_rim: var(--panel-rim);
}

.ui-panel.is-tooltip {
    --_base: var(--panel-tooltip-base);
    --_opacity: var(--panel-tooltip-opacity);
    --_rim-inner-width: var(--panel-tooltip-rim-inner-width);
    --_rim-inner: var(--panel-tooltip-rim-inner);
    --_rim-width: var(--panel-rim-width);
    --_rim: var(--panel-tooltip-rim);
}

.ui-panel.is-deep {
    --_base: var(--panel-deep-base);
    --_edge-width: var(--panel-deep-edge-width);
    --_edge: var(--panel-deep-edge);
    --_rim-width: var(--panel-rim-width);
    --_rim: var(--panel-rim);
}

.ui-panel.is-block,
.ui-panel.is-block-dark {
    --_base: var(--panel-block-base);
    --_edge-width: var(--panel-block-edge-width);
    --_edge: var(--panel-block-edge);
    --_shadow: var(--panel-block-shadow);
}

.ui-panel.is-block-dark {
    --_fill: var(--panel-block-dark-fill);
}
</style>
