<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="fullsize background">
        <Transition name="background-fade">
            <div
                v-if="currentBackground"
                :key="currentBackground"
                class="fullsize background__image"
                :style="{ backgroundImage: `url(&quot;${currentBackground}&quot;)` }"
            />
        </Transition>
        <div class="fullsize background__overlay" :class="{ active: blur }" />
    </div>
</template>

<script lang="ts" setup>
import { currentBackground } from "@renderer/logic/background";

defineProps<{
    blur?: boolean;
}>();
</script>

<style lang="scss" scoped>
.background {
    @extend .fullsize;
    left: 0;
    top: 0;
    background: #000;
    z-index: -1;
    &__image {
        background-size: cover;
        background-position: center;
        z-index: -1;
    }
    &__overlay {
        background-color: rgba(0, 0, 0, 0.65);
        backdrop-filter: blur(0px);
        z-index: -1;
        transition:
            background-color,
            backdrop-filter 0.4s ease-in-out;
        &.active {
            background-color: rgba(0, 0, 0, 0.45);
            backdrop-filter: blur(7px) saturate(90%);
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
