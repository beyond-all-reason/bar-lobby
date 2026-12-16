<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The necklace: the mission timeline along the bottom of the stage. One pearl for each mission of the campaign, in
order: those played, the next one to play, and the ones still locked after it. Each pearl stands for its mission's
planet, with the mission's number above it and the rank earned below.

- The next mission's pearl is larger, in a ring, with an accented number.
- At most seven show. Seven or fewer are centred on the track; more, and seven show with the next mission in the
  middle, and "‹" and "›" step to older and later ones one at a time.
- A pearl is a button: `select` asks for that mission to be put on show. A locked pearl does not answer.

The planet on a pearl is a flat disc with a two-letter code; its colour is the token `--planet-<planet>`, falling back
to `--planet-other`. Structure only; every value is a token.
-->

<template>
    <nav class="ui-necklace" :class="{ 'is-windowed': windowed }" :aria-label="label">
        <span class="track" aria-hidden="true"></span>
        <button v-if="first > 0" class="step older" type="button" :title="olderLabel" @click="back += 1">‹</button>
        <button v-if="first < last" class="step newer" type="button" :title="newerLabel" @click="back -= 1">›</button>
        <button
            v-for="(pearl, index) in visible"
            :key="pearl.n"
            class="pearl"
            :class="{ 'is-next': pearl.n === next, 'is-shown': pearl.n === shown }"
            :style="{ '--_place': place(index), '--_planet': `var(--planet-${pearl.planet}, var(--planet-other))` }"
            type="button"
            :disabled="pearl.locked"
            :title="pearl.label"
            :aria-current="pearl.n === shown ? 'true' : undefined"
            @click="emit('select', pearl.n)"
        >
            <span class="number">{{ pearl.n }}</span>
            <span class="disc"
                ><span class="code">{{ pearl.code }}</span></span
            >
            <UiRankDiamonds class="rank" :rank="pearl.rank" />
        </button>
    </nav>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from "vue";
import UiRankDiamonds from "@renderer/components/ui/UiRankDiamonds.vue";

export interface Pearl {
    /** The mission's number in its campaign. */
    n: number;
    /** For the tooltip: the mission's name and planet. */
    label: string;
    /** The planet's id, which picks its colour token (`--planet-<id>`). */
    planet: string;
    /** Two letters for the planet. */
    code: string;
    /** The rank earned; 0 for a mission not yet won. */
    rank: 0 | 1 | 2 | 3;
    /** Laid out but not open yet: drawn faint, and it does not answer. */
    locked?: boolean;
}

const props = withDefaults(
    defineProps<{
        pearls: Pearl[];
        /** The number of the next mission to play. */
        next: number;
        /** The number of the mission on show. */
        shown: number;
        /** The accessible name of the timeline. */
        label?: string;
        /** The tooltips of the step buttons. */
        olderLabel?: string;
        newerLabel?: string;
    }>(),
    { label: "Missions", olderLabel: "Older missions", newerLabel: "Newer missions" }
);

const emit = defineEmits<{ select: [n: number] }>();

const WINDOW = 7;
/** How many missions the window has been stepped back from where it rests; negative is forward. */
const back = ref(0);
watch(
    () => [props.pearls.length, props.next],
    () => (back.value = 0)
);

const windowed = computed(() => props.pearls.length > WINDOW);
/** The furthest the window can start. */
const last = computed(() => Math.max(0, props.pearls.length - WINDOW));
/** Where the window rests: with the next mission in its middle, as far as the ends allow. */
const rest = computed(() => {
    const next = props.pearls.findIndex((pearl) => pearl.n === props.next);
    return Math.min(last.value, Math.max(0, (next < 0 ? props.pearls.length - 1 : next) - Math.floor(WINDOW / 2)));
});
const first = computed(() => Math.min(last.value, Math.max(0, rest.value - back.value)));
const visible = computed(() => props.pearls.slice(first.value, first.value + WINDOW));
/** A pearl's place, in pitches from the origin: the middle of the track when all fit, its right-hand end when not. */
const place = (index: number) => (windowed.value ? index - (visible.value.length - 1) : index - (visible.value.length - 1) / 2);
</script>

<style lang="scss" scoped>
.ui-necklace {
    --_origin: 50%;

    position: absolute;
    left: var(--necklace-left);
    top: var(--necklace-top);
    width: var(--necklace-width);
    height: var(--necklace-height);
    font-family: var(--necklace-font);
    line-height: normal;
}

.ui-necklace.is-windowed {
    --_origin: 100%;
}

.track {
    position: absolute;
    left: 0;
    right: 0;
    top: var(--necklace-track-top);
    height: var(--necklace-track-width);
    background: var(--necklace-track);
}

/* A pearl is a column centred on its place along the track: number, disc on the track, rank. */
.pearl {
    --_size: var(--necklace-pearl-size);
    --_ring: transparent;
    --_number: var(--necklace-number);

    position: absolute;
    left: calc(var(--_origin) + var(--_place) * var(--necklace-pitch));
    top: 0;
    width: var(--necklace-pearl-size-next);
    height: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    translate: -50% 0;
    cursor: pointer;
}

/* A pearl keeps its own look on hover, whatever a global button style does. */
.pearl:hover {
    background: none;
}

.pearl:disabled {
    opacity: var(--necklace-locked-opacity);
    cursor: default;
}

.pearl.is-shown {
    --_ring: var(--necklace-ring-shown);
}

.pearl.is-next {
    --_size: var(--necklace-pearl-size-next);
    --_ring: var(--necklace-ring);
    --_number: var(--necklace-number-next);
}

.number,
.disc,
.ui-necklace .rank {
    position: absolute;
    left: 50%;
    translate: -50% 0;
}

.number {
    top: var(--necklace-number-top);
    font-size: var(--necklace-number-size);
    font-weight: var(--necklace-number-weight);
    color: var(--_number);
}

.disc {
    top: var(--necklace-track-top);
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--_size);
    height: var(--_size);
    box-sizing: border-box;
    border: var(--necklace-ring-width) solid var(--_ring);
    border-radius: var(--radius-round);
    background: var(--_planet);
    translate: -50% -50%;
}

.code {
    font-size: var(--necklace-code-size);
    font-weight: var(--necklace-code-weight);
    color: var(--necklace-code);
}

.ui-necklace .rank {
    top: var(--necklace-rank-top);
}

.step {
    position: absolute;
    top: var(--necklace-track-top);
    width: var(--necklace-step-size);
    height: var(--necklace-step-size);
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    font-size: var(--necklace-step-font-size);
    line-height: var(--necklace-step-size);
    color: var(--necklace-step);
    translate: 0 -50%;
    cursor: pointer;
}

.step:hover {
    background: none;
}

.step.older {
    left: var(--necklace-step-offset);
}

.step.newer {
    right: var(--necklace-step-offset);
}
</style>
