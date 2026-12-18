<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Development only: how the planet scene's last camera move goes, drawn. A few lines of facts (where from and to, the
style, the kind of move, how long and how far, the closest it comes to a planet), then eight small charts against the
move's time, then the camera's path close to each end. A line or a dot on each follows the camera while the move plays.

The move is the one the scene last planned, whether it is still playing or has arrived. It is sampled once when it is
planned (see trace.ts in the rig); only the line at the current moment changes from frame to frame.
-->

<template>
    <div class="move-charts">
        <div v-if="!move" class="none">{{ say("noMove") }}</div>
        <template v-else>
            <div class="facts">
                <div>{{ say("route", { from: placed(move.summary.from), to: placed(move.summary.to) }) }}</div>
                <div>
                    <b>{{ move.ctx.style.label }}</b>
                    {{
                        say(move.summary.reaimed ? "factsReaimed" : "facts", {
                            kind: say(`kinds.${move.summary.navigation}`),
                            seconds: move.summary.duration.toFixed(1),
                            distance: fixed(move.summary.distance),
                        })
                    }}
                </div>
                <div>{{ say("closest", { clearance: fixed(move.summary.minClearance), body: move.summary.closestBody }) }}</div>
            </div>
            <LineChart
                v-for="chart in charts"
                :key="chart.id"
                :title="say(`titles.${chart.id}`)"
                :series="chart.series"
                :u="progress"
                :min="chart.min"
                :max="chart.max"
                :guides="chart.guides"
            />
            <PathPlot :ctx="move.ctx" :trace="move.trace" :u="progress" />
        </template>
    </div>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import LineChart from "@renderer/scene3d/dev/LineChart.vue";
import type { Series } from "@renderer/scene3d/dev/LineChart.vue";
import PathPlot from "@renderer/scene3d/dev/PathPlot.vue";
import { say as sayText } from "@renderer/scene3d/dev/text";
import type { SceneDevTextKey } from "@renderer/scene3d/dev/text";
import { planetDirector } from "@renderer/scene3d/director";
import { solidsOf, summariseMove, traceMove } from "@renderer/scene3d/rig";
import type { PoseRef, ProgressChannel } from "@renderer/scene3d/rig";

// This component's own lines, by their names under its heading among the tools' words.
type Under<Key, Prefix extends string> = Key extends `${Prefix}.${infer Rest}` ? Rest : never;
type ChartsKey = Under<SceneDevTextKey, "charts">;
const say = (key: ChartsKey, named: Record<string, string | number> = {}) => sayText(`charts.${key}`, named);

type ChartId = "turning" | "screen" | "view" | "distance" | "speed" | "push" | "arrival" | "effects";
interface Chart {
    id: ChartId;
    series: Series[];
    min?: number;
    max?: number;
    guides?: number[];
}

// One colour for each kind of thing drawn, the same in every chart.
const COLORS = { x: "#ff6b6b", y: "#7bd88f", z: "#6bb5ff", look: "#ffd166", fov: "#c792ea", hero: "#9aa5b1", white: "var(--text-primary)" };

/** How far through the move on show the camera is: all that changes from frame to frame. */
const progress = planetDirector.progress;

/** The move on show, sampled and summed up. Worked out once when a move is planned, not each frame. */
const move = computed(() => {
    const ctx = planetDirector.shownMove.value;
    if (!ctx) return null;
    // The camera's clearance is measured to every solid body of the world, not only the two the move is between.
    const world = planetDirector.pack.value?.data.world;
    const trace = traceMove(ctx, 240, world ? solidsOf(world) : undefined);
    return { ctx, trace, summary: summariseMove(ctx, trace) };
});

const fixed = (value: number, digits = 2) => (Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(digits));
const percent = (share: number | null) => (share === null ? undefined : `${Math.round(share * 100)}%`);
/** A placement as "shot@body" or "shot@body/site". */
const placed = (ref: PoseRef) => `${ref.shot}@${ref.body}${ref.site ? `/${ref.site}` : ""}`;

// Speeds and distances span from a crawl beside a planet to thousands on a crossing, so they are drawn on a log scale.
const log = (values: number[]) => values.map((v) => Math.log10(1 + Math.abs(v)));
// The same, keeping the sign: above the line is speeding up, below is braking.
const signedLog = (values: number[]) => values.map((v) => Math.sign(v) * Math.log10(1 + Math.abs(v)));

const charts = computed<Chart[]>(() => {
    if (!move.value) return [];
    const { ctx, trace, summary } = move.value;
    const { ch } = trace;
    const peak = (value: number) => say("peak", { value: fixed(value) });
    // How much of a channel's change is done, with the share of the move by which it has arrived.
    const arriving = (name: "x" | "y" | "z" | "turning" | "fov" | "hero", channel: ProgressChannel, color: string): Series => ({
        name: say(`series.${name}`),
        color,
        values: trace.progress[channel],
        note: percent(summary.arrivals[channel]),
    });
    // Faster-than-light is drawn on the same chart as turning and rolling, as a block the chart's full height,
    // because the three must not overlap.
    const top = Math.max(30, summary.peakTurnRate);
    const firstFov = ch.fov[0] ?? 0;
    return [
        {
            id: "turning",
            min: 0,
            series: [
                {
                    name: say("series.turn"),
                    color: COLORS.look,
                    values: ch.turnRate,
                    note: say("peakTurn", { value: fixed(summary.peakTurnRate) }),
                },
                { name: say("series.roll"), color: COLORS.y, values: ch.rollRate },
                { name: say("series.ftl"), color: COLORS.z, values: ch.ftl.map((v) => (v > 0.02 ? top : 0)) },
            ],
        },
        // How the planets at each end move on screen while they are visibly discs: the things the eye follows.
        {
            id: "screen",
            min: 0,
            series: [
                { name: say("series.slide"), color: COLORS.x, values: ch.planetDrift, note: peak(summary.peakPlanetDrift) },
                { name: say("series.growth"), color: COLORS.y, values: ch.planetGrowth, note: peak(summary.peakPlanetGrowth) },
            ],
        },
        // On the way in: where the destination sits in the view.
        {
            id: "view",
            min: 0,
            guides: [25],
            series: [{ name: say("series.targetOff"), color: COLORS.x, values: ch.targetOff, note: peak(Math.max(0, ...ch.targetOff)) }],
        },
        {
            id: "distance",
            series:
                ctx.navigation === "travel"
                    ? [
                          { name: say("series.from", { body: ctx.a.body }), color: COLORS.x, values: log(ch.distFrom) },
                          { name: say("series.to", { body: ctx.b.body }), color: COLORS.z, values: log(ch.distTo) },
                      ]
                    : [{ name: ctx.a.body, color: COLORS.z, values: log(ch.distFrom) }],
        },
        {
            id: "speed",
            min: 0,
            series: [
                {
                    name: say("series.speed"),
                    color: COLORS.white,
                    values: log(ch.speed),
                    note: say("peakSpeed", { value: fixed(summary.peakSpeed) }),
                },
            ],
        },
        // The push a real body would need to move this way.
        {
            id: "push",
            guides: [0],
            series: [
                { name: say("series.push"), color: COLORS.white, values: signedLog(ch.push) },
                { name: say("series.sideways"), color: COLORS.x, values: signedLog(ch.sideways) },
            ],
        },
        {
            id: "arrival",
            min: -0.1,
            max: 1.1,
            guides: [0, 1],
            series: [
                arriving("x", "x", COLORS.x),
                arriving("y", "y", COLORS.y),
                arriving("z", "z", COLORS.z),
                arriving("turning", "look", COLORS.look),
                arriving("fov", "fov", COLORS.fov),
                arriving("hero", "hx", COLORS.hero),
            ],
        },
        {
            id: "effects",
            guides: [0],
            series: [
                { name: say("series.fovChange"), color: COLORS.fov, values: ch.fov.map((v) => v - firstFov) },
                { name: say("series.roll"), color: COLORS.y, values: ch.roll },
                { name: say("series.shake"), color: COLORS.x, values: ch.shake.map((v) => v * 20) },
                { name: say("series.ftlTimes"), color: COLORS.z, values: ch.ftl.map((v) => v * 3) },
            ],
        },
    ];
});
</script>

<style lang="scss" scoped>
.move-charts {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
}

.none,
.facts {
    color: var(--text-secondary);
    font-size: var(--font-size-12);
    line-height: var(--line-height-normal);
}

.facts b {
    color: var(--text-primary);
    font-weight: var(--font-weight-semibold);
}
</style>
