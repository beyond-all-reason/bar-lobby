<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The planet scene's canvas. Each frame it advances the director and draws what it says. It draws at full rate while
the camera moves or a planet is loading, a few times a second at rest (fewer while the background is blurred
behind a screen), and not at all while the window is hidden. It says `ready` once, when the planet the camera first
rests on has been read in and drawn, so whatever covers the canvas until then can be lifted.
-->

<template>
    <canvas ref="canvas" class="scene-canvas" />
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { brandingLogic } from "@renderer/logic/branding";
import { planetDirector } from "@renderer/scene3d/director";
import { Stage } from "@renderer/scene3d/stage/stage";

const props = defineProps<{
    blur?: boolean;
}>();

/** Frames a second at rest: the clouds drift slowly, so a few are enough. */
const RESTING_FPS = 20;
const RESTING_BLURRED_FPS = 8;

const emit = defineEmits<{ ready: [] }>();

const canvas = ref<HTMLCanvasElement>();
let toldReady = false;
let stage: Stage | null = null;
let rafHandle = 0;
let timerHandle = 0;
let lastTime = 0;
let stopWatch: (() => void) | undefined;

function wantsFullRate(): boolean {
    return planetDirector.busy.value || !!stage?.loading;
}

function draw(now: number): void {
    rafHandle = 0;
    if (!stage) return;
    const seconds = lastTime ? Math.min(0.1, (now - lastTime) / 1000) : 0;
    lastTime = now;
    try {
        const frame = planetDirector.frame(seconds);
        if (frame) {
            stage.setTurns(frame.turns);
            stage.setSiteOnShow(frame.site);
            stage.render(frame.camera, frame.style, frame.sun, frame.bound);
            if (!toldReady && stage.settled) {
                toldReady = true;
                emit("ready");
            }
        }
    } catch (error) {
        // Frames are all that play a move, and the interface is kept back over a trip's faster-than-light. A frame
        // that cannot be drawn must not leave the camera stopped there with nothing to click: the scene goes back to
        // the still pictures, where every trip has arrived.
        planetDirector.fail(error);
        return;
    }
    schedule();
}

/** Ask for the next frame: on the next display refresh, or after a pause at rest. */
function schedule(): void {
    if (rafHandle || timerHandle || !stage || document.hidden) return;
    if (wantsFullRate()) {
        rafHandle = requestAnimationFrame(draw);
        return;
    }
    const fps = props.blur ? RESTING_BLURRED_FPS : RESTING_FPS;
    timerHandle = window.setTimeout(() => {
        timerHandle = 0;
        rafHandle = requestAnimationFrame(draw);
    }, 1000 / fps);
}

function stop(): void {
    if (rafHandle) cancelAnimationFrame(rafHandle);
    if (timerHandle) clearTimeout(timerHandle);
    rafHandle = timerHandle = 0;
}

/** A move starting must not wait out a resting pause. */
function wake(): void {
    if (timerHandle) {
        clearTimeout(timerHandle);
        timerHandle = 0;
    }
    schedule();
}

function onVisibility(): void {
    if (document.hidden) stop();
    else {
        // The time spent hidden is not played back.
        lastTime = 0;
        schedule();
    }
}

onMounted(() => {
    const pack = planetDirector.pack.value;
    if (!canvas.value || !pack) return;
    try {
        stage = new Stage(canvas.value, { planetsBase: pack.base, smokeTexture: brandingLogic.texture("tenebrium-smoke") });
    } catch (error) {
        planetDirector.fail(error);
        return;
    }
    stopWatch = watch(
        planetDirector.pack,
        (next) => {
            if (next && stage) stage.setWorld(next.data.world, next.planets);
        },
        { immediate: true }
    );
    watch(planetDirector.busy, (busy) => busy && wake());
    document.addEventListener("visibilitychange", onVisibility);
    schedule();
});

onBeforeUnmount(() => {
    stop();
    stopWatch?.();
    document.removeEventListener("visibilitychange", onVisibility);
    stage?.dispose();
    stage = null;
});
</script>

<style lang="scss" scoped>
@use "@renderer/styles/_mixins.scss" as *;
.scene-canvas {
    @include fullsize;
    display: block;
}
</style>
