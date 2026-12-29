<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="intro fullsize">
        <video v-if="index < clips.length" ref="videoEl" :key="index" :src="clips[index]" @click="end" @ended="next"></video>
    </div>
</template>

<script lang="ts" setup>
import { brandingLogic } from "@renderer/logic/branding";
import { nextTick, onMounted, onUnmounted, Ref, ref } from "vue";

const FADE_OUT_MS = 1000;

const videoEl: Ref<HTMLVideoElement | null> = ref(null);

const emit = defineEmits(["complete"]);

const clips = brandingLogic.introSequence();
console.debug("Intro videos:", clips);

const index = ref(0);
let finished = false;
let fadeTimer: number | undefined;

async function playCurrent() {
    await nextTick();
    const video = videoEl.value;
    if (!video || finished) return;

    try {
        video.volume = 0.2;
        await video.play();
    } catch (err) {
        console.debug(`Intro video ${clips[index.value]} could not play:`, err);
        next();
        return;
    }

    // The last clip hands over before it ends, so the intro fades out over its final second.
    if (index.value === clips.length - 1) {
        fadeTimer = window.setTimeout(end, Math.max(0, video.duration * 1000 - FADE_OUT_MS));
    }
}

function next() {
    if (finished) return;
    if (index.value + 1 >= clips.length) {
        end();
        return;
    }

    index.value++;
    playCurrent();
}

// A click skips the whole intro, not just the clip playing.
function end() {
    if (finished) return;
    finished = true;
    window.clearTimeout(fadeTimer);
    emit("complete");
}

onMounted(() => (clips.length ? playCurrent() : end()));
onUnmounted(() => window.clearTimeout(fadeTimer));
</script>

<style lang="scss" scoped>
.intro {
    background: var(--bg);
    z-index: 1000;
}
video {
    width: 100%;
    height: 100%;
    object-fit: cover;
}
</style>
