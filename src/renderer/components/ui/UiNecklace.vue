<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The necklace: the mission timeline along the bottom of the stage. One pearl for each mission it is given, in order.
Each pearl stands for its mission's planet, with the mission's number above it and the rank earned below.

- The pearl of the mission on show is marked: its own size, an accented ring round it and an accented number, and no
  rank under it. It says where the player is, whichever mission that is. A necklace of one pearl marks it more
  quietly, with a larger disc in a fine ring and a plain number.
- The next mission to play has a quieter ring close round it. When it is also the one on show, it looks on show.
- At most seven show. Seven or fewer are centred on the track; more, and seven show from the track's right-hand end
  back, with the next mission in the middle as far as the ends allow, and "‹" and "›" step to older and later ones
  one at a time.
- A pearl is a button: `select` asks for that mission to be put on show. A locked pearl does not answer.
- The pearls sit on a thread, drawn behind them like the string of a necklace. It runs the length of the track, or a
  little past the first and the last pearl where that is further, and towards each end it thins to a point and fades
  out. Where the last pearl of a long necklace sits at the end of the track, the thread ends under it.
- Where pearls are out of view past an end of the track, the whole string fades out towards that end, thread and
  pearls together; the step buttons do not.

The planet on a pearl is its picture where the pearl has one: a small square picture of the whole planet, cut to a
disc. Without one, and when the picture cannot be loaded, it is a flat disc with a two-letter code, whose colour is
the token `--planet-<planet>`, falling back to `--planet-other`. Structure only; every value is a token.
-->

<template>
    <nav class="ui-necklace" :class="{ 'is-windowed': windowed, 'is-single': pearls.length === 1 }" :aria-label="label">
        <button v-if="first > 0" class="step older" type="button" :title="olderLabel" @click="back += 1">‹</button>
        <button v-if="first < last" class="step newer" type="button" :title="newerLabel" @click="back -= 1">›</button>
        <span class="string" :class="{ 'has-older': first > 0, 'has-newer': first < last }" :style="{ '--_gaps': WINDOW - 1 }">
            <span
                v-if="visible.length"
                class="thread"
                aria-hidden="true"
                :style="{ '--_first': place(0), '--_last': place(visible.length - 1) }"
            ></span>
            <button
                v-for="(pearl, index) in visible"
                :key="pearl.n"
                class="pearl"
                :class="lookOf(pearl)"
                :style="{ '--_place': place(index), '--_planet': `var(--planet-${pearl.planet}, var(--planet-other))` }"
                type="button"
                :disabled="pearl.locked"
                :title="pearl.label"
                :aria-current="pearl.n === shown ? 'true' : undefined"
                @click="emit('select', pearl.n)"
            >
                <span class="number">{{ pearl.n }}</span>
                <span class="disc" :class="{ 'has-picture': pictureOf(pearl) }">
                    <img
                        v-if="pictureOf(pearl)"
                        class="picture"
                        :src="pictureOf(pearl)"
                        alt=""
                        draggable="false"
                        @error="failed.add(pearl.picture!)"
                    />
                    <span v-else class="code">{{ pearl.code }}</span>
                </span>
                <span v-if="lookOf(pearl)" class="ring" aria-hidden="true"></span>
                <UiRankDiamonds v-if="pearl.n !== shown" class="rank" :rank="pearl.rank" />
            </button>
        </span>
    </nav>
</template>

<script lang="ts" setup>
import { computed, reactive, ref, watch } from "vue";
import UiRankDiamonds from "@renderer/components/ui/UiRankDiamonds.vue";

export interface Pearl {
    /** The mission's number in its campaign. */
    n: number;
    /** For the tooltip: the mission's name and planet. */
    label: string;
    /** The planet's id, which picks its colour token (`--planet-<id>`). */
    planet: string;
    /** Two letters for the planet, shown where it has no picture. */
    code: string;
    /** The URL of the planet's picture: square, the whole planet filling it. */
    picture?: string;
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

// A pearl has one look. The mission on show comes first, so the next mission to play looks on show when it is both:
// two marked pearls would leave the player unsure which one the screen is about.
function lookOf(pearl: Pearl) {
    if (pearl.n === props.shown) return "is-shown";
    return pearl.n === props.next ? "is-next" : undefined;
}

// The pictures that could not be loaded: a pearl with one of them is drawn as a pearl without a picture.
const failed = reactive(new Set<string>());
const pictureOf = (pearl: Pearl) => (pearl.picture && !failed.has(pearl.picture) ? pearl.picture : undefined);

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
    position: absolute;
    left: var(--necklace-left);
    top: var(--necklace-top);
    width: var(--necklace-width);
    height: var(--necklace-height);
    font-family: var(--necklace-font);
    line-height: normal;
}

/* The string is the thread and the pearls: the track, and a margin past each of its ends for what reaches over them.
   Its mask is what fades it towards an end that pearls are out of view past: gone at one place, whole at another,
   each counted from that end of the track. Seven pearls leave room at the track's left-hand end and none at its
   right, so the right-hand fade is set that much further out: the pearl nearest either end fades as much. */
.string {
    --_room: calc(var(--necklace-width) - var(--_gaps) * var(--necklace-pitch));
    --_origin: 50%;
    --_gone-older: 0px;
    --_whole-older: 0px;
    --_gone-newer: 0px;
    --_whole-newer: 0px;

    position: absolute;
    left: calc(-1 * var(--necklace-string-margin));
    right: calc(-1 * var(--necklace-string-margin));
    top: 0;
    bottom: 0;
    mask-image: linear-gradient(
        to right,
        transparent var(--_gone-older),
        #000 var(--_whole-older),
        #000 calc(100% - var(--_whole-newer)),
        transparent calc(100% - var(--_gone-newer))
    );
    pointer-events: none;
}

.is-windowed .string {
    --_origin: calc(100% - var(--necklace-string-margin));
}

.string.has-older {
    --_gone-older: calc(var(--necklace-string-margin) + var(--necklace-edge-fade-from));
    --_whole-older: calc(var(--necklace-string-margin) + var(--necklace-edge-fade-to));
}

.string.has-newer {
    --_gone-newer: calc(var(--necklace-string-margin) + var(--necklace-edge-fade-from) - var(--_room));
    --_whole-newer: calc(var(--necklace-string-margin) + var(--necklace-edge-fade-to) - var(--_room));
}

/* The thread runs through the pearls' centres, from one end of the track to the other, or from a little before the
   first pearl to a little after the last where that is further. Towards each end it thins to a point over one stretch
   and fades out over another, neither more than half its length. The outline is for a box as tall as the thread is
   thick. */
.thread {
    --_start: min(
        var(--necklace-string-margin),
        calc(var(--_origin) + var(--_first) * var(--necklace-pitch) - var(--necklace-thread-overrun))
    );
    --_end: min(
        var(--necklace-string-margin),
        calc(100% - var(--_origin) - var(--_last) * var(--necklace-pitch) - var(--necklace-thread-overrun))
    );
    --_taper-start: min(var(--necklace-thread-taper), 50%);
    --_taper-end: min(var(--necklace-thread-taper), 50%);
    --_fade-start: min(var(--necklace-thread-fade), 50%);
    --_fade-end: min(var(--necklace-thread-fade), 50%);

    position: absolute;
    left: var(--_start);
    right: var(--_end);
    top: var(--necklace-track-top);
    height: var(--necklace-thread-width);
    background: var(--necklace-thread);
    clip-path: polygon(
        0 50%,
        var(--_taper-start) 0,
        calc(100% - var(--_taper-end)) 0,
        100% 50%,
        calc(100% - var(--_taper-end)) 100%,
        var(--_taper-start) 100%
    );
    mask-image: linear-gradient(to right, transparent, #000 var(--_fade-start), #000 calc(100% - var(--_fade-end)), transparent);
    translate: 0 -50%;
}

/* Towards an end the string fades at, the thread starts where the string is gone, and the string's fade is its own. */
.has-older .thread {
    --_start: var(--_gone-older);
    --_fade-start: 0px;
}

.has-newer .thread {
    --_end: var(--_gone-newer);
    --_fade-end: 0px;
}

/* The last pearl of a long necklace sits at the end of the track: the thread ends under it, whole. */
.is-windowed .string:not(.has-newer) .thread {
    --_end: var(--necklace-string-margin);
    --_taper-end: 0px;
    --_fade-end: 0px;
}

/* A pearl is a column centred on its place along the thread: number, disc on the thread, rank. */
.pearl {
    --_size: var(--necklace-pearl-size);
    --_ring: transparent;
    --_ring-size: var(--necklace-ring-size);
    --_ring-width: var(--necklace-ring-width);
    --_number: var(--necklace-number);
    --_number-size: var(--necklace-number-size);

    position: absolute;
    left: calc(var(--_origin) + var(--_place) * var(--necklace-pitch));
    top: 0;
    width: var(--necklace-ring-size);
    height: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    translate: -50% 0;
    pointer-events: auto;
    cursor: pointer;
}

/* A pearl keeps its own look on hover, whatever a global button style does. */
.pearl:hover {
    background: none;
}

/* A locked pearl is faint. Its disc is dimmed and not seen through, as the thread runs behind it. */
.pearl:disabled {
    cursor: default;
}

.pearl:disabled .number,
.pearl:disabled .rank {
    opacity: var(--necklace-locked-opacity);
}

.pearl:disabled .disc {
    filter: brightness(var(--necklace-locked-brightness));
}

.pearl.is-shown {
    --_size: var(--necklace-pearl-size-shown);
    --_ring: var(--necklace-ring);
    --_number: var(--necklace-number-shown);
    --_number-size: var(--necklace-number-size-shown);
}

.pearl.is-next {
    --_ring: var(--necklace-ring-next);
    --_ring-size: var(--necklace-ring-size-next);
}

.is-single .pearl.is-shown {
    --_size: var(--necklace-pearl-size-single);
    --_ring-size: var(--necklace-ring-size-single);
    --_ring-width: var(--necklace-ring-width-single);
    --_number: var(--necklace-number);
    --_number-size: var(--necklace-number-size);
}

.number,
.disc,
.ring,
.ui-necklace .rank {
    position: absolute;
    left: 50%;
    translate: -50% 0;
}

.number {
    top: var(--necklace-number-top);
    font-size: var(--_number-size);
    font-weight: var(--necklace-number-weight);
    color: var(--_number);
}

.disc,
.ring {
    top: var(--necklace-track-top);
    border-radius: var(--radius-round);
    translate: -50% -50%;
}

.disc {
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--_size);
    height: var(--_size);
    overflow: hidden;
    // The planet's colour over a backing nothing shows through: the thread runs behind the disc.
    background: linear-gradient(var(--_planet), var(--_planet)) var(--necklace-pearl-backing);
}

.disc.has-picture {
    background: var(--necklace-pearl-backing);
}

.picture {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.code {
    font-size: var(--necklace-code-size);
    font-weight: var(--necklace-code-weight);
    color: var(--necklace-code);
}

.ring {
    box-sizing: border-box;
    width: var(--_ring-size);
    height: var(--_ring-size);
    border: var(--_ring-width) solid var(--_ring);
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
