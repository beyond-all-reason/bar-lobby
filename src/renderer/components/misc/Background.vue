<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="fullsize background">
        <!-- With a scene driver, its canvas is drawn in place of the picture. -->
        <template v-if="canvas">
            <component :is="canvas.component" :key="canvas.key" class="background__scene" :blur="blur" @ready="lifted = true" />
            <!-- Over the canvas until it says it has drawn, so the scene is never seen arriving in pieces. -->
            <div class="fullsize background__cover" :class="{ lifted }" />
        </template>
        <Transition v-else name="background-fade">
            <div
                v-if="currentBackground"
                :key="currentBackground"
                class="fullsize background__image"
                :style="{ backgroundImage: `url(&quot;${currentBackground}&quot;)` }"
            />
        </Transition>
        <div class="fullsize background__overlay" :class="{ active: blur, 'background__overlay--scene': !!canvas }" />
    </div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { currentBackground } from "@renderer/logic/background";
import { sceneCanvas } from "@renderer/logic/scene";

defineProps<{
    blur?: boolean;
}>();

// What a scene driver draws with, once it is ready. Until then, and with no driver, the picture stays.
const canvas = computed(() => sceneCanvas());

// The cover over the canvas. A new canvas (another key, or the driver back in use) starts covered again. If it has
// not said it has drawn after a while, the cover lifts anyway: a slow or failed load must not leave the client's
// background blank.
const COVER_LONGEST = 15000;
const lifted = ref(false);
let liftAnyway: ReturnType<typeof setTimeout> | undefined;
watch(
    [() => !!canvas.value, () => canvas.value?.key],
    ([shown]) => {
        clearTimeout(liftAnyway);
        lifted.value = false;
        if (shown) liftAnyway = setTimeout(() => (lifted.value = true), COVER_LONGEST);
    },
    { immediate: true }
);
onBeforeUnmount(() => clearTimeout(liftAnyway));
</script>

<style lang="scss" scoped>
@use "@renderer/styles/_mixins.scss" as *;
.background {
    @include fullsize;
    left: 0;
    top: 0;
    background: var(--bg);
    z-index: -1;
    &__scene {
        z-index: -1;
    }
    // The same colour as behind the scene, so before it lifts there is simply nothing there yet.
    &__cover {
        background: var(--bg);
        z-index: -1;
        pointer-events: none;
        transition: opacity 0.9s ease-out;
        &.lifted {
            opacity: 0;
        }
    }
    &__image {
        background-size: cover;
        background-position: center;
        z-index: -1;
    }
    &__overlay {
        background-color: var(--scrim-4);
        backdrop-filter: blur(0px);
        z-index: -1;
        transition:
            background-color 0.4s ease-in-out,
            backdrop-filter 0.4s ease-in-out;
        &.active {
            background-color: var(--scrim-3);
            backdrop-filter: blur(7px) saturate(90%);
        }
        // The scrim was made to quieten the pictures. A driver's canvas is lit and vignetted for the screens that
        // sit on it, so the scrim is left off it; a blurred screen still gets its own.
        &--scene:not(.active) {
            background-color: transparent;
        }
    }
}

// The new image fades in over the old one, which stays put underneath until the fade is done.
.background-fade-enter-active {
    transition: opacity 1s ease-in-out;
}
.background-fade-leave-active {
    z-index: -2;
    transition: opacity 0s linear 1s;
}
.background-fade-enter-from,
.background-fade-leave-to {
    opacity: 0;
}
</style>
