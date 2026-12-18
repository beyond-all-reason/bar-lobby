<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Development only: the planet scene's camera, to tune by eye. Laid out as a lab panel: which style
every move is made in as a row of buttons, then that style's settings a line each, a name and a number box, under
headings that fold away. Only the settings the style's planner reads are shown, and each says what it does when the
pointer rests on it. An easing is picked from presets or by its four handles, with a small drawing of it. "Charts"
opens a second column that draws how the move on show goes.

It is a panel at the window's left side, not a dialog over it, so the camera is watched while a number is changed: a
change re-plans the move that is playing from where the camera is, and with nothing playing the last move is played
again to show it.

Nothing is written to the branding pack. The styles are the pack's until the client closes or "Back to the pack's" is
pressed; "Copy style" gives the style on show as the text its entry in the pack's styles.json would be.

One setting is not a style's: how tall the ground of a planet's region mesh stands (see regionTuning.ts). It shows
when a planet with such a mesh has been built, and goes back to the pack's value with the same button.
-->

<template>
    <aside v-if="modelValue" class="scene-camera">
        <div class="column">
            <header class="head">
                <span class="title">{{ say("camera.title") }}</span>
                <button class="chip" :class="{ on: charts }" @click="toggleCharts">
                    {{ say("camera.charts") }}
                </button>
                <div class="close" @click="emit('update:modelValue', false)">
                    <Icon :icon="closeThick" height="16" />
                </div>
            </header>
            <p v-if="!working || !active" class="hint">{{ say("camera.noScene") }}</p>
            <template v-else>
                <h2>{{ say("camera.style") }}</h2>
                <div class="line">
                    <button
                        v-for="style in working.styles"
                        :key="style.id"
                        class="chip"
                        :class="{ on: style.id === working.active }"
                        :title="noteOf(style)"
                        @click="working.active = style.id"
                    >
                        {{ style.label }}
                    </button>
                </div>
                <div class="line">
                    <button class="chip" @click="planetDirector.replay()">{{ say("camera.replay") }}</button>
                    <button class="chip" @click="copy">
                        {{ say(copied ? "camera.copied" : "camera.copy") }}
                    </button>
                    <button class="chip" @click="restore">{{ say("camera.restore") }}</button>
                    <button class="chip" :class="{ on: replayOnChange }" @click="replayOnChange = !replayOnChange">
                        {{ say("camera.replayOnChange") }}
                    </button>
                </div>

                <ul v-if="problems.length" class="problems">
                    <li v-for="problem in problems" :key="problem">{{ problem }}</li>
                </ul>

                <!-- Planets with or without their clouds, to look at the ground. Not part of a style. -->
                <section>
                    <h2>{{ say("camera.planet") }}</h2>
                    <div class="dials">
                        <label>
                            <span>{{ say("camera.clouds") }}</span>
                            <button
                                class="chip"
                                :class="{ on: regionTuning.clouds }"
                                @click.prevent="regionTuning.clouds = !regionTuning.clouds"
                            >
                                {{ regionTuning.clouds ? "on" : "off" }}
                            </button>
                        </label>
                        <label>
                            <span>{{ say("camera.cloudDetail") }}</span>
                            <button
                                class="chip"
                                :class="{ on: regionTuning.cloudDetail }"
                                @click.prevent="regionTuning.cloudDetail = !regionTuning.cloudDetail"
                            >
                                {{ regionTuning.cloudDetail ? "on" : "off" }}
                            </button>
                        </label>
                        <label>
                            <span>{{ say("camera.cloudHeight") }}</span>
                            <input
                                class="box"
                                type="number"
                                :value="Math.round((regionTuning.cloudHeight ?? CLOUD_DETAIL.slab.deep) * 100000) / 100"
                                min="0.2"
                                max="20"
                                step="0.5"
                                @change="setCloudHeight(Number(($event.target as HTMLInputElement).value))"
                            />
                        </label>
                    </div>
                </section>

                <!-- A planet's region mesh, if one is on show: how tall its ground stands, live. Not part of a style. -->
                <section v-if="regionTuning.fromPack !== null">
                    <h2>{{ say("camera.region") }}</h2>
                    <div class="dials">
                        <label>
                            <span>{{ say("camera.groundHeight") }}</span>
                            <input
                                class="box"
                                type="number"
                                :value="regionTuning.heightScale ?? regionTuning.fromPack"
                                min="0"
                                max="8"
                                step="0.05"
                                @change="setGroundHeight(Number(($event.target as HTMLInputElement).value))"
                            />
                        </label>
                    </div>
                </section>

                <section v-for="section in sections" :key="section.id">
                    <h2 class="fold" @click="open[section.id] = !open[section.id]">
                        {{ say(`camera.sections.${section.id}`) }}
                        <span>{{ open[section.id] ? "−" : "+" }}</span>
                    </h2>
                    <template v-if="open[section.id]">
                        <div class="dials">
                            <label v-for="lever in section.levers" :key="lever.key" :title="lever.hint">
                                <span>{{ lever.label }}</span>
                                <button
                                    v-if="lever.kind === 'tick'"
                                    class="chip"
                                    :class="{ on: lever.value }"
                                    @click.prevent="set(lever, !lever.value)"
                                >
                                    {{ lever.value ? "on" : "off" }}
                                </button>
                                <input
                                    v-else-if="lever.kind === 'text'"
                                    class="box text"
                                    type="text"
                                    :value="lever.value"
                                    @change="set(lever, ($event.target as HTMLInputElement).value)"
                                />
                                <input
                                    v-else
                                    class="box"
                                    type="number"
                                    :value="lever.value"
                                    :min="lever.min"
                                    :max="lever.max"
                                    :step="lever.step"
                                    @change="set(lever, Number(($event.target as HTMLInputElement).value))"
                                />
                            </label>
                        </div>
                        <div v-for="easing in section.easings" :key="easing.key" class="easing" :title="easing.hint">
                            <div class="line">
                                <span>{{ easing.label }}</span>
                                <button
                                    v-for="preset in easing.presets"
                                    :key="preset.label"
                                    class="chip"
                                    :class="{ on: preset.handles.join() === easing.handles.join() }"
                                    @click="setEasing(easing, preset.handles)"
                                >
                                    {{ preset.label }}
                                </button>
                            </div>
                            <svg class="easing-plot" viewBox="0 0 100 60" preserveAspectRatio="none">
                                <line x1="0" y1="58" x2="100" y2="58" class="easing-axis" />
                                <polyline :points="easingRatePlot(easing.handles)" class="easing-rate" />
                                <polyline :points="easingPlot(easing.handles)" class="easing-curve" />
                            </svg>
                            <p class="hint">{{ say("camera.easingKey") }}</p>
                            <div class="dials handles">
                                <label v-for="(name, index) in HANDLES" :key="name">
                                    <span>{{ name }}</span>
                                    <input
                                        class="box"
                                        type="number"
                                        :value="easing.handles[index]"
                                        :min="index % 2 === 0 ? 0 : -0.5"
                                        :max="index % 2 === 0 ? 1 : 1.5"
                                        step="0.05"
                                        @change="setHandle(easing, index, Number(($event.target as HTMLInputElement).value))"
                                    />
                                </label>
                            </div>
                        </div>
                    </template>
                </section>
            </template>
        </div>
        <div v-if="charts" class="column charts">
            <MoveCharts />
        </div>
    </aside>
</template>

<script lang="ts" setup>
import { Icon } from "@iconify/vue";
import closeThick from "@iconify-icons/mdi/close-thick";
import { computed, reactive, ref, watch } from "vue";
import MoveCharts from "@renderer/scene3d/dev/MoveCharts.vue";
import { say } from "@renderer/scene3d/dev/text";
import { planetDirector } from "@renderer/scene3d/director";
import { regionTuning } from "@renderer/scene3d/regionTuning";
import { CLOUD_DETAIL } from "@renderer/scene3d/stage/planet/cloudDetail";
import { easingCurve } from "@renderer/scene3d/rig";
import type { Style, StylesFile } from "@renderer/scene3d/rig";

defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ "update:modelValue": [open: boolean] }>();

type SectionId = "movement" | "ftl" | "lens" | "shake" | "streaks" | "wisps" | "distortion" | "mosaic" | "vignette";
type Value = number | boolean | string;
type Handles = [number, number, number, number];

/** One setting of the style, by its path. */
interface Lever {
    key: string;
    path: string[];
    label: string;
    hint: string;
    kind: "number" | "tick" | "text";
    value: Value;
    min: number;
    max: number;
    step: number;
}

/** One easing of the style: its four handles, and presets to pick from. */
interface Easing {
    key: string;
    path: string[];
    label: string;
    hint: string;
    handles: Handles;
    presets: { label: string; handles: Handles }[];
}

// How a style moves: the settings its planner reads, in the order they are best tuned. See Style in the rig's types.
const MOVEMENT: Record<NonNullable<Style["planner"]>, string[]> = {
    curves: [
        "curve.pace",
        "curve.boost",
        "curve.hold",
        "curve.settle",
        "curve.startSlower",
        "curve.dropAt",
        "curve.turnLimit",
        "curve.turnBoost",
        "curve.lockOn",
        "curve.bank",
        "curve.bankNear",
        "shortest",
        "clearance",
        "curve.easing",
        "curve.turn",
    ],
    flyto: [
        "pace",
        "shortest",
        "startSlower",
        "arc",
        "swing",
        "swingEase",
        "swingBuild",
        "swingFar",
        "swingWithin",
        "faceTravel",
        "backwards",
        "lift",
        "momentum",
        "clearance",
        "landing.slower",
        "landing.from",
        "landing.settle",
        "linger.seconds",
        "linger.beyond",
    ],
};

// What speed brings on, the same for both planners.
const EFFECTS: [SectionId, string[]][] = [
    ["ftl", ["ftl.fadeIn", "ftl.fadeOut"]],
    ["lens", ["lensKick.degrees", "lensKick.from", "lensKick.full", "lean"]],
    ["shake", ["shake.degrees", "shake.from", "shake.full", "shake.frequency"]],
    ["streaks", ["streaks.opacity", "streaks.count", "streaks.length"]],
    ["wisps", ["wisps.opacity", "wisps.color", "wisps.sparks", "wisps.sparkColor", "wisps.edge", "wisps.thickness"]],
    [
        "distortion",
        [
            "distortion.stretch",
            "distortion.smear",
            "distortion.split",
            "distortion.shimmer",
            "distortion.ripple",
            "distortion.glitch",
            "distortion.flash",
            "distortion.tint",
        ],
    ],
    [
        "mosaic",
        [
            "mosaic.opacity",
            "mosaic.cells",
            "mosaic.moments",
            "mosaic.chains",
            "mosaic.speed",
            "mosaic.fill",
            "mosaic.even",
            "mosaic.outline",
        ],
    ],
    ["vignette", ["vignette.edges", "vignette.centre"]],
];

// One setting in both planners, each keeping it beside its own pace.
const START_SLOWER =
    "Mission start: times slower | 1, 12, 0.25 | The push-in onto the start shot as a mission starts: how many times longer it takes than the pace would make it, on the same path and with the same easing. 1 is no change.";

// Each setting by its name, a line each: its name | least, most, step | what it does. A setting
// not listed is named from its key and runs from 0 to 1.
const DIALS: Record<string, string> = {
    "curve.pace":
        "Pace | 0.2, 8, 0.1 | How fast the picture may change at most: 1 is a radian of turning a second, or the distance to the nearest planet multiplying by e in a second. Higher is quicker everywhere.",
    "curve.boost": "FTL: boost | 1, 20, 0.5 | How many times faster than the pace the crossing between planets may go.",
    "curve.hold": "FTL: hold s | 0, 5, 0.25 | The least seconds faster-than-light stays fully on, between coming on and going off.",
    "curve.settle":
        "Settle: times slower | 0.25, 5, 0.25 | How many times slower than the pace the last curve onto the shot is taken. 1 leaves it to the easing.",
    "curve.startSlower": START_SLOWER,
    "curve.dropAt":
        "Drop at x distance | 1.5, 12, 0.5 | Where the crossing ends and the settle begins: this many times the shot's own distance from its planet.",
    "curve.turnLimit":
        "Turn limit deg/s | 5, 180, 1 | The fastest the view may turn beside a planet. A turn is given the time that takes, so lower makes every turn longer.",
    "curve.turnBoost":
        "Turn: faster when far | 1, 6, 0.25 | How many times faster than the turn limit the view may turn once the camera is well away from a planet.",
    "curve.lockOn":
        "Ease onto the line s | 0, 3, 0.1 | How gently the view comes onto the line it will cross on, just before faster-than-light. 0 and it arrives with a clank.",
    "curve.bank":
        "Bank deg | -30, 45, 1 | On a trip between planets: how far the camera rolls into a turn when its view swings round at the turn limit. Negative leans the other way.",
    "curve.bankNear":
        "Bank deg, same planet | -30, 20, 0.5 | The same, for a move from one place to another on the same planet. Small, or every such move starts with a twitch.",
    pace: "Pace | 0.02, 1, 0.01 | Seconds for each unit of the move's size. Smaller is quicker.",
    shortest: "Shortest s | 0.1, 3, 0.1 | The least any move may take.",
    startSlower: START_SLOWER,
    clearance: "Clearance radii | 1, 6, 0.1 | The least height above any surface, in radii, unless an end of the move is lower.",
    arc: "Pull back | 0.1, 3, 0.1 | How far it pulls back to cross between planets. About 1.4 brings both into view; smaller skims across.",
    swing: "Swing limit deg/s | 5, 180, 1 | The fastest the view may swing. A move that would swing faster is made longer.",
    swingEase: "Swing ease s | 0, 3, 0.1 | Seconds a turn takes to come up to its full speed, and to die away again.",
    swingBuild: "Swing build | 0, 1, 0.05 | How much the opening turn of a trip keeps gathering speed until it hands over to the getaway.",
    swingFar: "Swing limit far out deg/s | 5, 360, 5 | The fastest the view may swing once the camera is well clear of a planet.",
    swingWithin:
        "Swing within | 1, 40, 1 | How far the camera pulls back while it turns: the swing is all done by three times this distance.",
    faceTravel:
        "Face the way it goes | 0, 1, 0.05 | Crossing between planets: 0 keeps looking from the side it left on; 1 swings right round to look ahead.",
    backwards:
        "May fly backwards | 0, 1, 1 | When the place it is going to is behind the camera, it crosses backwards, looking back at where it is leaving.",
    lift: "Lift | 0, 2, 0.05 | Swinging round one planet, how much further out it goes mid-swing.",
    momentum:
        "Momentum s | 0, 3, 0.1 | Seconds over which the velocity it already has is brought into a new move, when re-aimed in flight.",
    "landing.slower":
        "Landing: times slower | 1, 6, 0.25 | How many times slower the very end of a move is than it would have been. 1 is no change.",
    "landing.from": "Landing: from | 0, 0.95, 0.05 | Where in the move the slowing for the landing begins, as a share of the way through.",
    "landing.settle":
        "Landing: settle s | 0, 6, 0.25 | Arriving at a planet: the least seconds the last stretch in takes. 0 for no least time.",
    "linger.seconds":
        "Linger: s per tenfold | 0, 10, 0.5 | Seconds added to the middle of a crossing for every tenfold of distance beyond the distance below.",
    "linger.beyond": "Linger: beyond distance | 100, 20000, 100 | The distance, in units, beyond which a crossing starts to linger.",
    "ftl.fadeIn":
        "Fade in s | 0, 4, 0.1 | Seconds for faster-than-light to come fully on, from the moment the camera is lined up. 0 is a switch.",
    "ftl.fadeOut":
        "Fade out s | 0, 4, 0.1 | Seconds over which faster-than-light goes off. It is always fully off before the camera begins to turn.",
    "lensKick.degrees": "Lens kick deg | 0, 40, 1 | Degrees the lens widens at full speed.",
    "lensKick.from": "Kick from u/s | 0, 20000, 100 | The speed, in units a second, at which the lens begins to widen.",
    "lensKick.full": "Kick full at u/s | 100, 20000, 100 | The speed at which the lens is fully widened.",
    lean: "Lean | -1, 1, 0.01 | Degrees of roll per degree a second of sideways swing. Negative leans the other way.",
    "shake.degrees": "Shake deg | 0, 3, 0.05 | Degrees of shake when it is speeding up or slowing down hardest.",
    "shake.from": "Shake from | 0, 10, 0.1 | The change in speed a second, as a share of the speed, at which shake begins.",
    "shake.full": "Shake full at | 0.1, 10, 0.1 | The change in speed a second at which shake is at its most.",
    "shake.frequency": "Shake frequency | 1, 40, 1 | How many times a second the shake goes to and fro.",
    "streaks.opacity": "Opacity | 0, 1, 0.05 | How bright each streak is at full speed, 0 to 1.",
    "streaks.count": "How many | 0, 4000, 100 | How many streaks there are, 0 to 4000.",
    "streaks.length": "Length | 0, 60, 1 | How long each streak is at full speed, in world units.",
    "wisps.opacity":
        "Opacity | 0, 1, 0.05 | How strong the body of the Tenebrium smoke is at full, 0 to 1. 0 in every style of the pack: they did not work.",
    "wisps.color":
        "Tenebrium colour | 0, 1, 1 | The main Tenebrium colour: the tint for dim and middling light, and the colour of the wisps.",
    "wisps.sparks":
        "Sparks | 0, 1, 0.05 | How strong the sparks are at full, 0 to 1: thin bright threads over the smoke, in their own colour.",
    "wisps.sparkColor":
        "Tenebrium highlight | 0, 1, 1 | The Tenebrium highlight colour: the tint for the brightest light, and the colour of the sparks.",
    "wisps.edge":
        "Edge softness | 0, 1, 0.05 | How much of each sliver is soft edge: near 0 is cut out hard, 1 is soft right to its middle.",
    "wisps.thickness": "Thickness | 0.1, 4, 0.1 | How thick the slivers are: 1 is as designed, 0.5 is half as thick.",
    "distortion.stretch":
        "Stretch | 0, 1, 0.1 | The picture is pulled outwards from the point the camera is heading for, more towards the edges.",
    "distortion.smear":
        "Smear | 0, 1, 0.1 | Everything is blurred along the line out from the point ahead, so stars and streaks draw out into rays.",
    "distortion.split":
        "Colour split | 0, 1, 0.1 | The colours come apart along the line out from the point ahead, more towards the edges.",
    "distortion.shimmer": "Shimmer | 0, 1, 0.1 | A slow, even wobble through the whole picture.",
    "distortion.ripple": "Ripple | 0, 1, 0.1 | Uneven refraction streaming outwards from the point ahead, as if seen through smoke.",
    "distortion.glitch": "Glitch | 0, 1, 0.1 | While the distortion is fading in or out, how much it flickers, drops out and catches.",
    "distortion.flash":
        "Highlight flashes | 0, 1, 0.1 | Small flickering patches where the light takes the highlight colour and is brightened. Needs some tint.",
    "distortion.tint": "Tenebrium tint | 0, 1, 0.1 | Recolours the light in the picture in the Tenebrium colours. Dark stays dark.",
    "mosaic.opacity": "Strength | 0, 1, 0.05 | During faster-than-light, how strong a lit cell of the mosaic is, 0 to 1. 0 is no mosaic.",
    "mosaic.cells": "Cells | 50, 40000, 2500 | How many cells the mosaic has over the whole sky, 50 to 40000. More is smaller cells.",
    "mosaic.moments":
        "Moments a second | 0, 10, 0.5 | After the opening sweep, about how many single cells have a moment of their own each second in view.",
    "mosaic.chains":
        "Chains a second | 0, 5, 0.25 | After the opening sweep, about how many chains of light run along the cell walls each second in view.",
    "mosaic.speed": "Sweep speed | 1, 300, 5 | How fast the opening sweep spreads outwards from the middle, in degrees of sky a second.",
    "mosaic.fill": "Fill | 0, 1, 0.05 | How strong the light inside a lit cell is, 0 to 1.",
    "mosaic.even":
        "Fill evenness | 0, 1, 0.1 | How evenly the light fills a lit cell: 1 is a flat tile, 0 keeps the light to the cell's walls.",
    "mosaic.outline": "Outline | 0, 1, 0.1 | How strong the thin line round a lit cell is, 0 to 1.",
    "vignette.edges": "Edges | 0, 1, 0.05 | During faster-than-light, how far the outside of the view is darkened, 0 to 1.",
    "vignette.centre": "Centre | 0, 1, 0.05 | During faster-than-light, how far the middle of the view is darkened instead, 0 to 1.",
};

// The two easings of a curves style, with their presets.
const EASINGS: Record<string, { label: string; hint: string; presets: { label: string; handles: Handles }[] }> = {
    "curve.easing": {
        label: "Whole move",
        hint: "How much of the move is done by each moment, as in CSS cubic-bezier(x1, y1, x2, y2). The first pair shapes the start, the second the finish.",
        presets: [
            { label: "Quick off, long settle", handles: [0.1, 0, 0.3, 1] },
            { label: "Quicker off", handles: [0.06, 0, 0.22, 1] },
            { label: "Brisk", handles: [0.15, 0, 0.45, 1] },
            { label: "Gentle", handles: [0.25, 0, 0.5, 1] },
            { label: "Even", handles: [0.3, 0, 0.7, 1] },
        ],
    },
    "curve.turn": {
        label: "Opening turn",
        hint: "How the view turns to face the way it is going, over the time that turn takes. The turn begins with the move and is made while the camera sets off.",
        presets: [
            { label: "Rounded", handles: [0.3, 0, 0.7, 1] },
            { label: "Soft", handles: [0.45, 0, 0.55, 1] },
            { label: "Flat", handles: [0.2, 0, 0.8, 1] },
            { label: "Builds", handles: [0.55, 0, 0.75, 1] },
        ],
    },
};
const HANDLES = ["x1", "y1", "x2", "y2"];

// Settings a style may leave out, each with what leaving it out comes to. Its line is there all the same, at that
// number, and the setting is written into the style when it is changed.
const LEFT_OUT: Record<string, number> = { "curve.startSlower": 1, startSlower: 1 };

const copyOf = (styles: StylesFile) => JSON.parse(JSON.stringify(styles)) as StylesFile;
// "turnLimit" reads "Turn limit".
const worded = (name: string) =>
    name
        .replace(/([A-Z])/g, " $1")
        .replace(/^./, (first) => first.toUpperCase())
        .replace(/ ([A-Z])/g, (_, letter: string) => ` ${letter.toLowerCase()}`);
// A style's note is in the pack's file but not among what the rig reads.
const noteOf = (style: Style) => (style as Style & { note?: string }).note ?? "";

/** The styles as the pack gave them: what "Back to the pack's" goes by. */
const packs = ref<StylesFile | null>(null);
/** The styles being tuned. */
const working = ref<StylesFile | null>(null);
const problems = ref<string[]>([]);
const copied = ref(false);
/** With no move playing, a change plays the last move again to show itself. */
const replayOnChange = ref(true);
let replayLater: ReturnType<typeof setTimeout> | undefined;
/** Which headings are unfolded. How the camera moves is what is tuned most, so it starts open. */
const open = reactive<Record<string, boolean>>({ movement: true });
/** Whether the column of charts is shown, remembered between runs. */
const charts = ref(localStorage.getItem("sceneCamera.charts") === "on");

function toggleCharts() {
    charts.value = !charts.value;
    localStorage.setItem("sceneCamera.charts", charts.value ? "on" : "off");
}

// The scene's styles are taken when a pack gives them. From then on they change here only.
watch(
    () => planetDirector.styles.value,
    (styles) => {
        packs.value = styles ? copyOf(styles) : null;
        working.value = styles ? copyOf(styles) : null;
    },
    { immediate: true }
);

// Every change goes to the scene, which refuses styles it could not plan a move with and says why. A move that is
// playing takes the change at once. With none playing, the last move is played again once the change has landed.
function apply(styles: StylesFile, show: boolean) {
    problems.value = planetDirector.setStyles(copyOf(styles));
    clearTimeout(replayLater);
    if (problems.value.length > 0 || !show) return;
    if (planetDirector.busy.value) planetDirector.restyle();
    else if (replayOnChange.value) replayLater = setTimeout(() => planetDirector.replay(), 350);
}
// Watched as text, so a number changed, a style picked and the pack's own put back are all one kind of change. The
// pack's styles arriving is not a change to show.
watch(
    () => JSON.stringify(working.value),
    (now, before) => {
        if (working.value && now !== before) apply(working.value, before !== "null");
    }
);

const active = computed(() => working.value?.styles.find((style) => style.id === working.value?.active));

const read = (from: unknown, path: string[]): unknown =>
    path.reduce<unknown>((at, key) => (at && typeof at === "object" ? (at as Record<string, unknown>)[key] : undefined), from);

// The lever of one setting. None for a setting this style does not have, or for an easing, which is drawn apart.
function leverOf(style: Style, dotted: string): Lever[] {
    const path = dotted.split(".");
    const value = read(style, path) ?? LEFT_OUT[dotted];
    const [label, range, hint] = (DIALS[dotted] ?? `${worded(path.at(-1)!)} | 0, 1, 0.05 | `).split(" | ");
    const [min, max, step] = range.split(", ").map(Number);
    const base = { key: dotted, path, label, hint, min, max, step };
    if (typeof value === "boolean") return [{ ...base, kind: "tick", value }];
    if (typeof value === "string") return [{ ...base, kind: "text", value }];
    if (typeof value !== "number") return [];
    // A value the pack set beyond the usual range keeps room to move.
    return [{ ...base, kind: "number", value, min: Math.min(min, value), max: Math.max(max, value) }];
}

function easingOf(style: Style, dotted: string): Easing[] {
    const path = dotted.split(".");
    const value = read(style, path);
    const known = EASINGS[dotted];
    if (!known || !Array.isArray(value) || value.length !== 4) return [];
    return [{ key: dotted, path, ...known, handles: value as Handles }];
}

const sections = computed(() => {
    const style = active.value;
    if (!style) return [];
    const all: [SectionId, string[]][] = [["movement", MOVEMENT[style.planner ?? "flyto"]], ...EFFECTS];
    return all
        .map(([id, paths]) => ({
            id,
            levers: paths.flatMap((dotted) => leverOf(style, dotted)),
            easings: paths.flatMap((dotted) => easingOf(style, dotted)),
        }))
        .filter((section) => section.levers.length + section.easings.length > 0);
});

function put(path: string[], to: unknown) {
    const style = active.value;
    if (!style) return;
    (read(style, path.slice(0, -1)) as Record<string, unknown>)[path.at(-1)!] = to;
}

function set(lever: Lever, to: Value) {
    // A box cleared mid-edit gives nothing: the setting stays as it was.
    if (lever.kind !== "number") put(lever.path, to);
    else if (Number.isFinite(to)) put(lever.path, Math.min(lever.max, Math.max(lever.min, to as number)));
}

function setEasing(easing: Easing, handles: Handles) {
    put(easing.path, [...handles]);
}

function setHandle(easing: Easing, index: number, to: number) {
    if (!Number.isFinite(to)) return;
    // Each x stays within the curve; a y may overshoot a little either side.
    const next = [...easing.handles] as Handles;
    next[index] = index % 2 === 0 ? Math.min(1, Math.max(0, to)) : to;
    put(easing.path, next);
}

/** An easing drawn in a 100 by 60 box: time across, share done upwards. */
function easingPlot(handles: Handles): string {
    const eased = easingCurve(handles);
    const points: string[] = [];
    for (let i = 0; i <= 40; i++)
        points.push(`${((i / 40) * 100).toFixed(1)},${(58 - Math.min(1.1, Math.max(-0.1, eased.at(i / 40))) * 56).toFixed(1)}`);
    return points.join(" ");
}

/** How fast an easing is going at each moment, drawn in the same box: its slope, up to twice its average. */
function easingRatePlot(handles: Handles): string {
    const eased = easingCurve(handles);
    const points: string[] = [];
    for (let i = 0; i < 40; i++) {
        const rate = (eased.at((i + 1) / 40) - eased.at(i / 40)) * 40;
        points.push(`${(((i + 0.5) / 40) * 100).toFixed(1)},${(58 - Math.min(2.2, Math.max(0, rate)) * 25).toFixed(1)}`);
    }
    return points.join(" ");
}

/** The cloud layer's height, typed in as thousandths of the planet's radius. */
function setCloudHeight(to: number) {
    if (Number.isFinite(to)) regionTuning.cloudHeight = Math.min(20, Math.max(0.2, to)) / 1000;
}

function setGroundHeight(to: number) {
    if (Number.isFinite(to)) regionTuning.heightScale = Math.min(8, Math.max(0, to));
}

function restore() {
    if (packs.value) working.value = copyOf(packs.value);
    regionTuning.heightScale = null;
    regionTuning.clouds = true;
    regionTuning.cloudDetail = true;
    regionTuning.cloudHeight = null;
}

async function copy() {
    if (!active.value) return;
    await navigator.clipboard.writeText(JSON.stringify(active.value, null, 4));
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
}
</script>

<style lang="scss" scoped>
.scene-camera {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    // Over the screens, as the debug sidebar is at the other side, and under the flags.
    z-index: 15;
    display: flex;
    max-width: 60vw;
    border-right: 1px solid var(--line-strong);
    background: var(--bg);
    box-shadow: 5px 0 5px var(--shadow-3);
    font-size: var(--font-size-12);
    line-height: 1.35;
}

// Each column scrolls by itself, so the charts stay in view while a setting far down the list is changed.
.column {
    width: 340px;
    flex: none;
    overflow-y: auto;
    padding: var(--space-sm) var(--space-md) var(--space-xl);
    &.charts {
        width: 380px;
        border-left: 1px solid var(--line-subtle);
    }
}

.head {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    margin-bottom: var(--space-xs);
}

.title {
    margin-right: auto;
    font-weight: var(--font-weight-semibold);
    letter-spacing: var(--letter-spacing-wide);
}

.close {
    display: flex;
    cursor: pointer;
    opacity: 0.6;
    &:hover {
        opacity: 1;
    }
}

section {
    border-top: 1px solid var(--line-subtle);
    margin-top: var(--space-sm);
}

h2 {
    margin: var(--space-sm) 0 var(--space-xs);
    font-size: var(--font-size-11);
    font-weight: var(--font-weight-semibold);
    letter-spacing: var(--letter-spacing-wide);
    text-transform: uppercase;
    color: var(--text-muted);
    &.fold {
        display: flex;
        justify-content: space-between;
        cursor: pointer;
        &:hover {
            color: var(--text-primary);
        }
    }
}

.line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    margin-bottom: var(--space-xs);
}

.hint {
    margin: 0 0 var(--space-xs);
    font-size: var(--font-size-11);
    color: var(--text-muted);
}

// A small button: a style, a preset, an action. Lit when it is the one in use.
.chip {
    padding: 1px 7px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--text-secondary);
    font: inherit;
    cursor: pointer;
    &:hover {
        color: var(--text-primary);
        border-color: var(--line-emphasis);
    }
    &.on {
        color: var(--text-inverse);
        background: var(--text-primary);
        border-color: var(--text-primary);
    }
}

// One setting a line: its name, then its box at the right.
.dials {
    display: grid;
    grid-template-columns: 1fr;
    gap: 2px var(--space-md);
    margin-bottom: var(--space-xs);
    label {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: var(--space-sm);
        min-height: 22px;
        color: var(--text-secondary);
        &:hover {
            color: var(--text-primary);
        }
    }
    &.handles {
        grid-template-columns: repeat(4, 1fr);
        label {
            justify-content: flex-start;
            gap: 4px;
        }
        .box {
            width: 46px;
        }
    }
}

.box {
    width: 64px;
    padding: 1px 4px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--surface-1);
    color: var(--text-primary);
    font: inherit;
    text-align: right;
    &:focus {
        outline: none;
        border-color: var(--line-emphasis);
    }
    &.text {
        width: 76px;
        text-align: left;
    }
}

.easing {
    margin: var(--space-sm) 0;
}

.easing-plot {
    display: block;
    width: 100%;
    height: 56px;
    margin-bottom: 2px;
    background: var(--surface-1);
    border: 1px solid var(--line-subtle);
}

.easing-axis {
    stroke: var(--line-strong);
    stroke-width: 0.5;
}

.easing-curve,
.easing-rate {
    fill: none;
    vector-effect: non-scaling-stroke;
}

.easing-curve {
    stroke: var(--campaign-accent);
    stroke-width: 1.5;
}

.easing-rate {
    stroke: var(--text-muted);
    stroke-width: 1;
}

.problems {
    margin: var(--space-xs) 0;
    padding-left: var(--space-lg);
    color: var(--accent-danger-text);
}
</style>
