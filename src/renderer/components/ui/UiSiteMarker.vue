<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The mission's place on the planet: a ring with a fainter ring round it and, optionally, a label above. `at` is where it
sits on the stage, as fractions of the stage's width and height: the caller works that out from the camera, never from
a fixed pixel position, so the ring is on the site wherever the shot puts it. Structure only; every value is a token.
-->

<template>
    <div class="ui-site-marker" :style="{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }">
        <span class="halo" aria-hidden="true"></span>
        <span class="ring" aria-hidden="true"></span>
        <span v-if="label" class="label">{{ label }}</span>
    </div>
</template>

<script lang="ts" setup>
defineProps<{ at: { x: number; y: number }; label?: string }>();
</script>

<style lang="scss" scoped>
/* A point: everything is centred on it. */
.ui-site-marker {
    position: absolute;
    width: 0;
    height: 0;
    pointer-events: none;
}

.halo,
.ring {
    position: absolute;
    box-sizing: border-box;
    border-radius: var(--radius-round);
    translate: -50% -50%;
}

.halo {
    width: var(--site-marker-halo-size);
    height: var(--site-marker-halo-size);
    border: var(--site-marker-halo-width) solid var(--site-marker-halo);
}

.ring {
    width: var(--site-marker-size);
    height: var(--site-marker-size);
    border: var(--site-marker-edge-width) solid var(--site-marker-edge);
    background: var(--site-marker-fill);
}

.label {
    position: absolute;
    bottom: var(--site-marker-label-rise);
    translate: -50% 0;
    font-family: var(--site-marker-label-font);
    font-size: var(--site-marker-label-size);
    font-weight: var(--site-marker-label-weight);
    line-height: normal;
    color: var(--site-marker-label);
    text-shadow: var(--site-marker-label-shadow);
    white-space: nowrap;
}
</style>
