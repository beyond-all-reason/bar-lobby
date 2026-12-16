<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Development only: the camera's path drawn to scale close to each planet, from above and from the side, so the shape of
a departure or an arrival is seen. A whole trip drawn to scale would be a straight line with two dots, so each end
gets its own close-up. Whiskers show which way the camera is looking at every tenth of the move, and a larger dot
where it is now.
-->

<template>
    <div class="paths">
        <div v-for="(plot, p) in plots" :key="plot.key" class="plot">
            <div class="head">
                <span class="title">{{ plot.title }}</span>
                <span class="key cam">{{ say("charts.plot.path") }}</span>
                <span class="key look">{{ say("charts.plot.looking") }}</span>
            </div>
            <svg :viewBox="`0 0 ${W} ${H}`">
                <circle :cx="plot.planet.at[0]" :cy="plot.planet.at[1]" :r="plot.planet.r" class="body" />
                <polyline :points="plot.path" class="cam" />
                <g v-for="(tick, i) in plot.ticks" :key="i">
                    <line v-bind="tick.whisker" class="whisker" />
                    <circle :cx="tick.at[0]" :cy="tick.at[1]" r="1.7" class="tick" />
                </g>
                <g v-if="now[p]">
                    <line v-bind="now[p].whisker" class="whisker now-look" />
                    <circle :cx="now[p].at[0]" :cy="now[p].at[1]" r="3.2" class="now" />
                </g>
            </svg>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import { say } from "@renderer/scene3d/dev/text";
import type { SceneDevTextKey } from "@renderer/scene3d/dev/text";
import type { MoveContext, Trace, Vec3 } from "@renderer/scene3d/rig";

const props = defineProps<{
    ctx: MoveContext;
    /** The same move, sampled. */
    trace: Trace;
    /** Share of the move done, 0..1, for the dot at the current moment. */
    u: number;
}>();

// The drawing's own units: it is scaled as a whole to the width it is given.
const W = 340;
const H = 150;
const PAD = 12;
const WHISKER = 13;

type Point = [number, number];
interface Sample {
    /** Which sample of the trace it is. */
    index: number;
    /** Position relative to the planet's centre and unit look direction, in world axes. */
    p: Vec3;
    look: Vec3;
}

// The two ways each end is looked at. The side view is along the ground direction given to it.
const VIEWS: { name: string; title: SceneDevTextKey; flat: (v: Vec3, ground: Point) => Point }[] = [
    { name: "above", title: "charts.plot.above", flat: (v) => [v[0], v[2]] },
    {
        name: "side",
        title: "charts.plot.side",
        flat: (v, ground) => [v[0] * ground[0] + v[2] * ground[1], -v[1]],
    },
];

// Everything about the plots that is the same all through a move: worked out once for it, not each frame.
const plots = computed(() => {
    const { trace: tr, ctx } = props;
    const { x, y, z, tx, ty, tz, distFrom, distTo } = tr.ch;
    // A trip shows each end out to four times its shot's distance; a move on one planet is shown whole.
    const ends =
        ctx.navigation === "travel"
            ? [
                  { pose: ctx.a, near: distFrom, limit: distFrom[0] * 4 },
                  { pose: ctx.b, near: distTo, limit: distTo[tr.n] * 4 },
              ]
            : [{ pose: ctx.a, near: distFrom, limit: Infinity }];
    const tenths = new Set(Array.from({ length: 11 }, (_, k) => Math.round((k / 10) * tr.n)));

    return ends.flatMap(({ pose, near, limit }) => {
        const samples: Sample[] = [];
        for (let i = 0; i <= tr.n; i++) {
            if (near[i] > limit) continue;
            const look: Vec3 = [tx[i] - x[i], ty[i] - y[i], tz[i] - z[i]];
            const length = Math.hypot(...look) || 1;
            samples.push({
                index: i,
                p: [x[i] - pose.centre[0], y[i] - pose.centre[1], z[i] - pose.centre[2]],
                look: [look[0] / length, look[1] / length, look[2] / length],
            });
        }
        if (samples.length < 2) return [];

        // For the side view, look along the ground direction the path spreads least in, so its long side faces us.
        let sxx = 0;
        let szz = 0;
        let sxz = 0;
        for (const s of samples) {
            sxx += s.p[0] * s.p[0];
            szz += s.p[2] * s.p[2];
            sxz += s.p[0] * s.p[2];
        }
        const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz);
        const ground: Point = [Math.cos(angle), Math.sin(angle)];

        return VIEWS.map((view) => {
            const points = samples.map((s) => view.flat(s.p, ground));
            // Fit the path and the whole planet at one scale for both axes.
            const xs = [...points.map((point) => point[0]), -pose.radius, pose.radius];
            const ys = [...points.map((point) => point[1]), -pose.radius, pose.radius];
            const minX = Math.min(...xs);
            const maxX = Math.max(...xs);
            const minY = Math.min(...ys);
            const maxY = Math.max(...ys);
            const scale = Math.min((W - 2 * PAD) / Math.max(maxX - minX, 1e-6), (H - 2 * PAD) / Math.max(maxY - minY, 1e-6));
            const map = ([px, py]: Point): Point => [
                (W - (maxX - minX) * scale) / 2 + (px - minX) * scale,
                (H - (maxY - minY) * scale) / 2 + (py - minY) * scale,
            ];
            const mapped = points.map(map);
            // The dot of one sample, and the whisker out of it the way the camera is looking.
            const mark = (k: number) => {
                const at = mapped[k];
                const d = view.flat(samples[k].look, ground);
                return { at, whisker: { x1: at[0], y1: at[1], x2: at[0] + d[0] * WHISKER, y2: at[1] + d[1] * WHISKER } };
            };
            return {
                key: `${pose.body}-${view.name}`,
                title: say(view.title, { body: pose.body }),
                path: mapped.map((point) => `${point[0].toFixed(1)},${point[1].toFixed(1)}`).join(" "),
                planet: { at: map([0, 0]), r: pose.radius * scale },
                ticks: samples.flatMap((s, k) => (tenths.has(s.index) ? [mark(k)] : [])),
                indices: samples.map((s) => s.index),
                mark,
            };
        });
    });
});

// Where the camera is now on each plot, or null while it is somewhere that plot does not show.
const now = computed(() => {
    const index = Math.round(props.u * props.trace.n);
    return plots.value.map((plot) => {
        const k = plot.indices.findIndex((i) => i >= index);
        return k >= 0 && plot.indices[k] - index <= 1 ? plot.mark(k) : null;
    });
});
</script>

<style lang="scss" scoped>
// The two views of an end sit side by side.
.paths {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-sm) var(--space-md);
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

.key.cam {
    color: var(--text-primary);
}

.key.look {
    color: var(--accent-primary);
}

svg {
    display: block;
    width: 100%;
    border: 1px solid var(--line-strong);
    background: var(--bg);
}

polyline {
    fill: none;
    stroke-width: 1.3;
}

.cam {
    stroke: var(--text-primary);
}

.body {
    fill: var(--bg-3);
    stroke: var(--line-bright);
}

.tick {
    fill: var(--bg);
    stroke: var(--text-primary);
    stroke-width: 0.8;
}

.whisker {
    stroke: var(--accent-primary);
    stroke-width: 1;
    opacity: 0.75;
}

.now-look {
    stroke-width: 1.6;
    opacity: 1;
}

.now {
    fill: var(--text-primary);
}
</style>
