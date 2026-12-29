<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The necklace: the mission timeline along the bottom of the stage. One pearl for each mission it is given, in order.
Each pearl stands for its mission's planet, with the mission's number above it and the rank earned below.

- Under a pearl, its rank: a bar for each difficulty step won, in that rank's colour, and nothing before it is won.
- The pearl of the mission on show is marked: its own size, an accented ring round it and an accented number, and no
  rank under it. It says where the player is, whichever mission that is. A necklace of one pearl marks it more
  quietly, with a larger disc in a fine ring and a plain number.
- Where it is given a mark, a picture to frame the marked pearl with, that stands in place of the ring. There is one,
  over the thread and under the pearls. It is on the next pearl as soon as that is marked (see
  UiNecklaceMark). While the view goes through faster-than-light its glow is out and there is a portal in its ring (see
  UiNecklacePortal). Where the picture cannot be loaded, the ring is drawn.
- A pearl that is pointed at shows a ghost of the mark, and gives under a press. As it is marked, the mark comes back
  from that press in its own colours.
- At most seven show. Seven or fewer are centred on the track; more, and seven show from the track's right-hand end
  back, with the next mission in the middle as far as the ends allow, and "‹" and "›" step to older and later ones
  one at a time.
- A pearl is a button: `select` asks for that mission to be put on show. A locked pearl does not answer.
- The pearls are joined by a thread, a stretch of it between each two neighbours. It stops short of each pearl, and of
  the ring or mark round it, so no pearl touches it. Nothing runs past the first pearl or the last: a necklace of one
  pearl has no thread. Only towards an end that more pearls are out of view past does it run on,
  to say there are more that way.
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
                v-for="stretch in thread"
                :key="stretch.key"
                class="thread"
                :class="stretch.end"
                aria-hidden="true"
                :style="stretch.style"
            ></span>
            <Transition name="ghost">
                <UiNecklaceMark
                    v-if="ghostIndex >= 0"
                    :key="over"
                    ghost
                    lit
                    :down="down"
                    :place="place(ghostIndex)"
                    :picture="mark!"
                    :glow="glow"
                />
            </Transition>
            <Transition
                name="mark"
                appear
                appear-active-class="ghost-enter-active"
                appear-from-class="ghost-enter-from"
                :duration="{ enter: PRESSED, leave: LEFT }"
            >
                <UiNecklaceMark
                    v-if="framed && shownIndex >= 0"
                    :key="shown"
                    :place="place(shownIndex - first)"
                    :lit="rush === 0"
                    :picture="mark!"
                    :glow="glow"
                    :dim="pearls[shownIndex].locked"
                    :away="shownIndex < first || shownIndex >= first + visible.length"
                    @failed="markFailed = mark"
                />
            </Transition>
            <button
                v-for="(pearl, index) in visible"
                :key="pearl.n"
                class="pearl"
                :class="[lookOf(pearl), { 'is-ghosted': ghosted(pearl) }]"
                :style="{ '--_place': place(index), '--_planet': `var(--planet-${pearl.planet}, var(--planet-other))` }"
                type="button"
                :disabled="pearl.locked"
                :title="pearl.label"
                :aria-current="pearl.n === shown ? 'true' : undefined"
                @pointerenter="over = pearl.n"
                @pointerleave="leave(pearl)"
                @pointerdown="down = true"
                @pointerup="down = false"
                @focus="focused($event, pearl)"
                @blur="leave(pearl)"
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
                <UiNecklacePortal v-if="markOf(pearl) && rush > 0" :rush="rush" :mark="mark!" :light="glow" />
                <span v-if="lookOf(pearl) && !markOf(pearl)" class="ring" aria-hidden="true"></span>
                <span
                    v-if="pearl.n !== shown && pearl.rank"
                    class="rank"
                    :class="`is-rank-${pearl.rank}`"
                    role="img"
                    :aria-label="`${pearl.rank} / 3`"
                >
                    <span v-for="bar in pearl.rank" :key="bar" class="bar"></span>
                </span>
            </button>
        </span>
    </nav>
</template>

<script lang="ts" setup>
import { computed, reactive, ref, watch } from "vue";
import UiNecklaceMark from "@renderer/components/ui/UiNecklaceMark.vue";
import UiNecklacePortal from "@renderer/components/ui/UiNecklacePortal.vue";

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
        /** The number of the next mission to play, which the row rests on when it has more than fit. */
        next: number;
        /** The number of the mission on show. */
        shown: number;
        /** The accessible name of the timeline. */
        label?: string;
        /** The tooltips of the step buttons. */
        olderLabel?: string;
        newerLabel?: string;
        /** The URL of a picture to frame the marked pearl with in place of its ring, its ring's centre at its own. */
        mark?: string;
        /** The URL of a greyscale texture for the glow behind that picture: light where the texture is. */
        glow?: string;
        /** How hard the view rushes through faster-than-light, 0 to 1, for the portal its mark opens over the planet. */
        rush?: number;
    }>(),
    { rush: 0, label: "Missions", olderLabel: "Older missions", newerLabel: "Newer missions" }
);

const emit = defineEmits<{ select: [n: number] }>();

const lookOf = (pearl: Pearl) => (pearl.n === props.shown ? "is-shown" : undefined);

// The pictures that could not be loaded: a pearl with one of them is drawn as a pearl without a picture.
const failed = reactive(new Set<string>());
const pictureOf = (pearl: Pearl) => (pearl.picture && !failed.has(pearl.picture) ? pearl.picture : undefined);

// The marked pearl is framed by the mark, unless it could not be loaded.
const markFailed = ref<string>();
const framed = computed(() => !!props.mark && props.mark !== markFailed.value);
const markOf = (pearl: Pearl) => framed.value && pearl.n === props.shown;
const shownIndex = computed(() => props.pearls.findIndex((pearl) => pearl.n === props.shown));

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

/** How wide a pearl is with whatever is drawn round it: what the thread has to stop short of. */
function widthOf(pearl: Pearl) {
    if (markOf(pearl) || ghosted(pearl)) return "var(--necklace-mark-ring-size)";
    return lookOf(pearl) ? "var(--necklace-ring-size)" : "var(--necklace-pearl-size)";
}

/** The number of the pearl that is pointed at, or that the keyboard is on, and whether it is held down. */
const over = ref<number>();
const down = ref(false);
/** Where in view the ghost of the mark is: on the pearl that is pointed at, where it can be marked and is not. */
const ghostIndex = computed(() =>
    framed.value && over.value !== props.shown ? visible.value.findIndex((pearl) => pearl.n === over.value && !pearl.locked) : -1
);
const ghosted = (pearl: Pearl) => ghostIndex.value >= 0 && pearl.n === over.value;
function leave(pearl: Pearl) {
    if (over.value === pearl.n) over.value = undefined;
    down.value = false;
}
function focused(event: FocusEvent, pearl: Pearl) {
    if ((event.target as HTMLElement).matches(":focus-visible")) over.value = pearl.n;
}

/** How long the mark takes to spring back from the press that put it there, and to go from where it was, in ms. */
const PRESSED = 420;
const LEFT = 260;

/** The stretches of thread: one between each two pearls in view, and one past each end that more are out of view past. */
const thread = computed(() => {
    const pearls = visible.value;
    const from = (index: number) => ({
        "--_from": place(index),
        "--_from-width": widthOf(pearls[index]),
    });
    const to = (index: number) => ({ "--_to": place(index), "--_to-width": widthOf(pearls[index]) });
    const stretches: { key: string; end?: "older" | "newer"; style: Record<string, string | number> }[] = [];
    if (first.value > 0) stretches.push({ key: "older", end: "older", style: to(0) });
    for (let index = 1; index < pearls.length; index += 1) {
        stretches.push({ key: `to-${pearls[index].n}`, style: { ...from(index - 1), ...to(index) } });
    }
    if (first.value < last.value) stretches.push({ key: "newer", end: "newer", style: from(pearls.length - 1) });
    return stretches;
});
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
    --_mark-width: var(--necklace-mark-width);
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
    mask-repeat: repeat-y;
    // The fade is from side to side only: a glow reaches above and below the string.
    mask-clip: no-clip;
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

.is-single .string {
    --_mark-width: var(--necklace-mark-width-single);
}

/* A stretch of thread runs along the pearls' centres, from clear of one pearl to clear of the next, and gives way as a
   pearl is marked. Towards an end that pearls are out of view past, it runs on to where the string is gone. Each
   stretch is a sliver: as thick as the thread in the middle, and thinning to a point and to nothing at both ends. */
.thread {
    --_start: calc(var(--_origin) + var(--_from) * var(--necklace-pitch) + var(--_from-width) / 2 + var(--necklace-thread-gap));
    --_end: calc(100% - var(--_origin) - var(--_to) * var(--necklace-pitch) + var(--_to-width) / 2 + var(--necklace-thread-gap));

    position: absolute;
    left: var(--_start);
    right: var(--_end);
    top: var(--necklace-track-top);
    height: var(--necklace-thread-width);
    background: linear-gradient(to right, transparent, var(--necklace-thread) 42%, var(--necklace-thread) 58%, transparent);
    clip-path: polygon(0 50%, 50% 0, 100% 50%, 50% 100%);
    translate: 0 -50%;
    transition:
        left var(--necklace-thread-give-duration) var(--necklace-thread-give-easing),
        right var(--necklace-thread-give-duration) var(--necklace-thread-give-easing);
}

.thread.older {
    --_start: var(--_gone-older);
}

.thread.newer {
    --_end: var(--_gone-newer);
}

/* The mark is not seen to move from pearl to pearl: it goes from one, and is pressed into the other. */
.mark-leave-active {
    transition: opacity var(--necklace-mark-in-duration) ease-out;
}

.mark-leave-to {
    opacity: 0;
}

.mark-enter-active :deep(.mark) {
    animation: pressed var(--necklace-press-duration) ease-out;
}

@keyframes pressed {
    from {
        opacity: var(--necklace-ghost-opacity);
        scale: var(--necklace-press-scale);
    }

    25% {
        opacity: 1;
        scale: var(--necklace-press-scale);
    }

    60% {
        scale: var(--necklace-press-overshoot);
    }

    to {
        scale: 1;
    }
}

.ghost-enter-active,
.ghost-leave-active {
    transition: opacity var(--necklace-ghost-duration) ease-out;
}

.ghost-enter-from,
.ghost-leave-to {
    opacity: 0;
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

/* The pearl the mark's ghost is on is as large as it would be with the mark, and gives under a press with it. */
.pearl.is-ghosted {
    --_size: var(--necklace-pearl-size-shown);
}

.pearl:active:not(.is-shown) .disc {
    scale: var(--necklace-press-scale);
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
    transition:
        width var(--necklace-ghost-duration) ease-out,
        height var(--necklace-ghost-duration) ease-out,
        scale var(--necklace-press-down-duration) ease-out;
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
    display: flex;
    gap: var(--necklace-rank-bar-gap);
    color: var(--necklace-rank-1);
}

.rank.is-rank-2 {
    color: var(--necklace-rank-2);
}

.rank.is-rank-3 {
    color: var(--necklace-rank-3);
}

.bar {
    width: var(--necklace-rank-bar-width);
    height: var(--necklace-rank-bar-height);
    background: currentColor;
}

@media (prefers-reduced-motion: reduce) {
    .ui-necklace {
        --necklace-press-scale: 1;
        --necklace-press-overshoot: 1;
    }

    .thread,
    .disc {
        transition: none;
    }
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
    pointer-events: auto;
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
