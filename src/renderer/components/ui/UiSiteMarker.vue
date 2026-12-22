<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The name over the mission's place on the planet. The place's mark itself, a ring on the ground, is not drawn here: it
is part of the scene, on the planet, and the scene says where it is on screen (see SceneMark in
@renderer/logic/scene-driver). `at` is that: the mark's middle as shares of the stage's width and height, and how far
out the mark reaches. The name stands just clear of the mark's top and follows it as the camera moves. With no mark
to be seen (`at` is null) there is no name either: it comes as the mark is drawn in and goes as it goes.
Structure only; every value is a token.
-->

<template>
    <Transition name="marker">
        <div v-if="at && label" class="ui-site-marker" :style="{ left: `${at.x * 100}%`, top: `${(at.y - at.radius) * 100}%` }">
            <span class="label">{{ label }}</span>
        </div>
    </Transition>
</template>

<script lang="ts" setup>
defineProps<{ at: { x: number; y: number; radius: number } | null; label?: string }>();
</script>

<style lang="scss" scoped>
/* A point, the top of the mark: the name is centred over it. */
.ui-site-marker {
    position: absolute;
    width: 0;
    height: 0;
    pointer-events: none;
}

/* It comes in the time the mark takes to draw in, and goes in the time the mark takes to fade. */
.marker-enter-active {
    transition: opacity var(--site-marker-draw-in);
}

.marker-leave-active {
    transition: opacity var(--site-marker-fade-out);
}

.marker-enter-from,
.marker-leave-to {
    opacity: 0;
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
