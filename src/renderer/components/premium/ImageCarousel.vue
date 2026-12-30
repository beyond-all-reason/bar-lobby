<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Pictures shown one at a time, fading from each to the next. They move on by themselves, except under the pointer or
while the view is off screen, and the arrows and dots go to one at once. A single picture has neither.
-->

<template>
    <div class="image-carousel" @mouseenter="hovered = true" @mouseleave="hovered = false">
        <Transition name="picture">
            <img :key="images[index]" class="picture" :src="images[index]" alt="" />
        </Transition>
        <template v-if="images.length > 1">
            <button class="arrow previous" type="button" :aria-label="t('lobby.premium.previousImage')" @click="show(index - 1)">
                <Icon :icon="chevronLeft" />
            </button>
            <button class="arrow next" type="button" :aria-label="t('lobby.premium.nextImage')" @click="show(index + 1)">
                <Icon :icon="chevronRight" />
            </button>
            <div class="dots">
                <button
                    v-for="(image, i) in images"
                    :key="image"
                    class="dot"
                    :class="{ current: i === index }"
                    type="button"
                    :aria-label="t('lobby.premium.showImage', { number: i + 1 })"
                    @click="show(i)"
                ></button>
            </div>
        </template>
    </div>
</template>

<script lang="ts" setup>
import { onActivated, onDeactivated, ref, watchEffect } from "vue";
import { Icon } from "@iconify/vue";
import chevronLeft from "@iconify-icons/mdi/chevron-left";
import chevronRight from "@iconify-icons/mdi/chevron-right";
import { useTypedI18n } from "@renderer/i18n";

const SHOWN_FOR_MS = 6000;

const props = defineProps<{ images: readonly string[] }>();
const { t } = useTypedI18n();

const index = ref(0);
const show = (to: number) => (index.value = (to + props.images.length) % props.images.length);

const hovered = ref(false);
const onScreen = ref(true);
onActivated(() => (onScreen.value = true));
onDeactivated(() => {
    onScreen.value = false;
    // A view that goes from under the pointer gets no mouseleave.
    hovered.value = false;
});

// Reading the index here starts the time over for every picture, however it came to be shown.
watchEffect((onCleanup) => {
    if (hovered.value || !onScreen.value || props.images.length < 2) return;
    const next = index.value + 1;
    const timer = setTimeout(() => show(next), SHOWN_FOR_MS);
    onCleanup(() => clearTimeout(timer));
});
</script>

<style lang="scss" scoped>
.image-carousel {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border: var(--picture-edge-width) solid var(--picture-edge);
    background: var(--bg);
}

.picture {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.picture-enter-active,
.picture-leave-active {
    transition: opacity var(--premium-image-fade) ease-in-out;
}
.picture-enter-from,
.picture-leave-to {
    opacity: 0;
}

.arrow,
.dot {
    padding: 0;
    border: 0;
    cursor: pointer;
}

.arrow {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    display: grid;
    place-items: center;
    padding: var(--space-sm);
    border-radius: var(--radius-round);
    background: var(--scrim-3);
    font-size: var(--font-size-32);
    color: var(--text-secondary);
    &:hover {
        background: var(--scrim-5);
        color: var(--text-primary);
    }
    &.previous {
        left: var(--space-md);
    }
    &.next {
        right: var(--space-md);
    }
}

.dots {
    position: absolute;
    left: 50%;
    bottom: var(--space-md);
    transform: translateX(-50%);
    display: flex;
    flex-direction: row;
    gap: var(--space-sm);
    padding: var(--space-sm);
    border-radius: var(--radius-pill);
    background: var(--scrim-3);
}

.dot {
    width: var(--premium-dot-size);
    height: var(--premium-dot-size);
    border-radius: var(--radius-round);
    background: var(--surface-5);
    &:hover {
        background: var(--surface-6);
    }
    &.current {
        background: var(--text-primary);
    }
}
</style>
