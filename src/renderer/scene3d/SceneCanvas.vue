<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The planet scene's canvas. Each frame it advances the director and draws what it says. It draws at full rate while
the camera moves or a planet is loading, a few times a second at rest (fewer while the background is blurred
behind a screen), and not at all while the window is hidden. On the landing view at rest the camera leans a very
little towards the pointer (see parallax.ts), at full rate only until it has settled. It says `ready` once, when the planet the camera first
rests on has been read in and drawn, so whatever covers the canvas until then can be lifted.

The graphics card can drop all it holds for the canvas, as when its driver resets. The planets' pictures are let go of
once they are on the card, so there is nothing to fill it again from: the canvas is made anew when the card is back,
and reads the planets in again. If it isn't back soon, the scene goes to the still pictures.
-->

<template>
    <canvas ref="canvas" class="scene-canvas" />
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { brandingLogic } from "@renderer/logic/branding";
import { planetDirector } from "@renderer/scene3d/director";
import { readMarkLook } from "@renderer/scene3d/markLook";
import { PARALLAX_SHOTS, Parallax } from "@renderer/scene3d/parallax";
import { planetTuning } from "@renderer/scene3d/planetTuning";
import { Stage } from "@renderer/scene3d/stage/stage";

const props = defineProps<{
    blur?: boolean;
}>();

/** Frames a second at rest: the clouds drift slowly, so a few are enough. */
const RESTING_FPS = 20;
const RESTING_BLURRED_FPS = 8;

/** Milliseconds the graphics context may stay lost before the still pictures are used instead. */
const LOST_LONGEST = 10000;

const emit = defineEmits<{ ready: [] }>();

const canvas = ref<HTMLCanvasElement>();
let toldReady = false;
let stage: Stage | null = null;
let rafHandle = 0;
let timerHandle = 0;
let lastTime = 0;
let stopWatch: (() => void) | undefined;
let lost = false;
let lostHandle = 0;
/** The site whose mark was last asked for, to know when another is. */
let marked: string | null = null;
const parallax = new Parallax();
let stillness: MediaQueryList | undefined;

function wantsFullRate(): boolean {
    // A mark drawing in or fading is moving too, though the camera may be at rest.
    return planetDirector.busy.value || !!stage?.loading || !!stage?.marks.busy || parallax.busy;
}

/** The parallax is for a shot at rest that is plainly seen: not on a move, under a blur, or for a player who asked for less motion. */
function hasParallax(): boolean {
    const { to, phase } = planetDirector.report.value;
    return !!to && PARALLAX_SHOTS.has(to.shot) && phase === "arrived" && !props.blur && !stillness?.matches && planetTuning.parallax > 0;
}

/** How far the parallax may move the camera, in the world's units. */
function parallaxReach(): number {
    const body = planetDirector.pack.value?.data.world.bodies.find((one) => one.id === planetDirector.body.value);
    return planetTuning.parallax * (body?.radius ?? 1);
}

function onPointer(event: PointerEvent): void {
    parallax.point((event.clientX / window.innerWidth) * 2 - 1, 1 - (event.clientY / window.innerHeight) * 2);
    // Only when there is somewhere to go: waking on every event would put off the resting frames.
    if (timerHandle && wantsFullRate()) wake();
}

function draw(now: number): void {
    rafHandle = 0;
    if (!stage) return;
    const seconds = lastTime ? Math.min(0.1, (now - lastTime) / 1000) : 0;
    lastTime = now;
    try {
        const frame = planetDirector.frame(seconds);
        parallax.follow(hasParallax());
        parallax.step(seconds);
        // Without its context there is nothing to draw on, but the camera goes on, so the interface isn't kept back.
        if (frame && !lost) {
            stage.setTurns(frame.turns);
            if (frame.site !== marked) {
                marked = frame.site;
                // Each mark is drawn as the theme has it when it comes: the theme can change while the scene is up.
                if (marked && canvas.value) stage.marks.wear(readMarkLook(canvas.value));
            }
            stage.setSiteOnShow(frame.site);
            stage.render(parallax.shift(frame.camera, parallaxReach()), frame.style, frame.sun, frame.bound);
            planetDirector.sawMark(stage.marks.seen);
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

// The renderer asks for the context back, which the browser then gives when it can.
function onContextLost(): void {
    lost = true;
    clearTimeout(lostHandle);
    lostHandle = window.setTimeout(() => {
        // Nobody sees the canvas of a hidden window, so it can wait.
        if (document.hidden) onContextLost();
        else planetDirector.fail(new Error("The graphics context was lost and did not come back"));
    }, LOST_LONGEST);
}

function onContextRestored(): void {
    clearTimeout(lostHandle);
    // Lost before it had drawn anything, it may be the scene that the card can't take: not tried over and over.
    if (toldReady) planetDirector.renew();
    else planetDirector.fail(new Error("The graphics context was lost while the scene was loading"));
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
    canvas.value.addEventListener("webglcontextlost", onContextLost);
    canvas.value.addEventListener("webglcontextrestored", onContextRestored);
    stopWatch = watch(
        planetDirector.pack,
        (next) => {
            if (next && stage) stage.setWorld(next.data.world, next.planets);
        },
        { immediate: true }
    );
    watch(planetDirector.busy, (busy) => busy && wake());
    document.addEventListener("visibilitychange", onVisibility);
    stillness = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    // Taken on its way down, so nothing in the interface can keep it back.
    window.addEventListener("pointermove", onPointer, { capture: true, passive: true });
    schedule();
});

onBeforeUnmount(() => {
    stop();
    stopWatch?.();
    clearTimeout(lostHandle);
    canvas.value?.removeEventListener("webglcontextlost", onContextLost);
    canvas.value?.removeEventListener("webglcontextrestored", onContextRestored);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pointermove", onPointer, { capture: true });
    stage?.dispose();
    stage = null;
    planetDirector.sawMark(null);
});
</script>

<style lang="scss" scoped>
@use "@renderer/styles/_mixins.scss" as *;
.scene-canvas {
    @include fullsize;
    display: block;
}
</style>
