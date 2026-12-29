<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Development only: one small chart of a camera move. A few series against the move's time, each with its name in its
own colour above the chart, and a line down it at the current moment. The numbers at the right are the top and the
bottom of what is drawn.
-->

<template>
    <div class="chart">
        <div class="head">
            <span class="title">{{ title }}</span>
            <span v-for="s in series" :key="s.name" class="key" :class="{ off: !s.values }" :style="{ color: s.color }"
                >{{ s.name }}<i v-if="s.note">{{ s.note }}</i></span
            >
        </div>
        <svg :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none">
            <line v-for="g in guides ?? []" :key="g" x1="0" :x2="W" :y1="y(g)" :y2="y(g)" class="guide" />
            <polyline v-for="line in lines" :key="line.name" :points="line.points" :style="{ stroke: line.color }" />
            <line :x1="u * W" :x2="u * W" y1="0" :y2="H" class="cursor" />
        </svg>
        <div class="scale">
            <span>{{ label(range.hi) }}</span>
            <span>{{ label(range.lo) }}</span>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed } from "vue";

export interface Series {
    name: string;
    /** Any CSS colour, a design token included. */
    color: string;
    /** Left out or null, the series is not drawn and its name is struck through. */
    values: number[] | null | undefined;
    /** Shown after the name, for example a peak. */
    note?: string;
}

const props = defineProps<{
    title: string;
    series: Series[];
    /** Share of the move done, 0..1, for the line at the current moment. */
    u: number;
    /** Fixed range. Left out, the chart fits its data. */
    min?: number;
    max?: number;
    /** Level lines at these values. */
    guides?: number[];
}>();

// The drawing's own units. It is stretched to the width it is given, so only the height is real: see the svg's below.
const W = 340;
const H = 64;
const PAD = 4;

const shown = computed(() =>
    props.series.filter((s): s is Series & { values: number[] } => Array.isArray(s.values) && s.values.length > 1)
);

const range = computed(() => {
    let lo = props.min ?? Infinity;
    let hi = props.max ?? -Infinity;
    if (props.min === undefined || props.max === undefined) {
        for (const s of shown.value)
            for (const v of s.values) {
                if (props.min === undefined && v < lo) lo = v;
                if (props.max === undefined && v > hi) hi = v;
            }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { lo: 0, hi: 1 };
    // A flat line is drawn across the middle.
    if (hi - lo < 1e-9) return { lo: lo - 0.5, hi: hi + 0.5 };
    return { lo, hi };
});

const y = (v: number) => H - PAD - ((v - range.value.lo) / (range.value.hi - range.value.lo)) * (H - 2 * PAD);

const lines = computed(() =>
    shown.value.map((s) => ({
        ...s,
        points: s.values.map((v, i) => `${((i / (s.values.length - 1)) * W).toFixed(1)},${y(v).toFixed(1)}`).join(" "),
    }))
);

const label = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
</script>

<style lang="scss" scoped>
.chart {
    position: relative;
    font-size: var(--font-size-11);
    line-height: var(--line-height-tight);
}

.head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-xs) var(--space-md);
    margin-bottom: var(--space-xs);
}

.title {
    margin-right: auto;
    color: var(--text-secondary);
}

.key.off {
    opacity: 0.3;
    text-decoration: line-through;
}

.key i {
    margin-left: var(--space-sm);
    font-style: normal;
    opacity: 0.75;
}

svg {
    display: block;
    width: 100%;
    height: 64px;
    border: 1px solid var(--line-strong);
    background: var(--bg);
}

polyline {
    fill: none;
    stroke-width: 1.4;
    vector-effect: non-scaling-stroke;
}

.guide {
    stroke: var(--line-strong);
    stroke-width: 1;
    stroke-dasharray: 3 3;
    vector-effect: non-scaling-stroke;
}

.cursor {
    stroke: var(--text-primary);
    stroke-width: 1;
    opacity: 0.7;
    vector-effect: non-scaling-stroke;
}

// The top and bottom of the range, over the right-hand end of the drawing.
.scale {
    position: absolute;
    right: var(--space-sm);
    bottom: var(--space-xs);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    height: 60px;
    color: var(--text-secondary);
    text-align: right;
    pointer-events: none;
}
</style>
