// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The planet scene behind the scene contract: it holds the camera (resting on a shot, or playing a planned move),
// takes the client's placements through the pack's placement map, and reports where the camera really is. The
// canvas draws whatever it says each frame and advances it with frame(). Nothing else moves the camera, but for
// skip(): where no frames can come (a hidden window gets none), it ends the move without playing it.

import { computed, reactive, ref, shallowRef } from "vue";
import type { SceneMark } from "@renderer/logic/scene-driver";
import { findStyle, ftlGone, ftlWindow, placeFrame, prepare, resolveShot, rushOver, stillState, validate } from "@renderer/scene3d/rig";
import type { CameraState, MoveContext, PoseRef, SceneData, Style, StylesFile, Vec3 } from "@renderer/scene3d/rig";
import { placeSun, swingSun } from "@renderer/scene3d/stage/planet/choose";
import { placementResolver } from "@renderer/scene3d/placements";
import type { ClientPlacement } from "@renderer/scene3d/placements";
import { loadPlanetPack } from "@renderer/scene3d/pack";
import type { PlanetPack } from "@renderer/scene3d/pack";

export type DirectorPhase = "moving" | "held" | "arriving" | "arrived";

export interface ShowHow {
    cut?: boolean;
    hold?: boolean;
}

/**
 * A move to another place has that place's mark drawn from this many seconds before it ends: the camera is coming in
 * by then, and the mark finishes drawing in about as it comes to rest.
 */
export const MARK_LEAD = 0.5;

const samePose = (a: PoseRef, b: PoseRef) => a.shot === b.shot && a.body === b.body && (a.site ?? "") === (b.site ?? "");
const sameClient = (a: ClientPlacement | null, b: ClientPlacement | null) => !!a && !!b && a.shot === b.shot && a.body === b.body && (a.site ?? "") === (b.site ?? "");

const state = reactive({
    status: "off" as "off" | "loading" | "ready" | "failed",
    /** Where the camera rests when no move plays: a world placement. */
    rest: null as PoseRef | null,
    mode: "rest" as "rest" | "move",
    /** Share of the move on show that is done. */
    u: 0,
    /** While true, the move waits where it is and only its effects clock runs: the hold. */
    stasis: false,
    /** How far each body is turned about its axis, radians by id. */
    turns: {} as Record<string, number>,
    /** The client placement last asked for. */
    asked: null as ClientPlacement | null,
});

const pack = shallowRef<PlanetPack | null>(null);
const move = shallowRef<MoveContext | null>(null);
/** How many times the canvas has been made anew for the same pack. */
const renewals = ref(0);
let resolve: ((to: ClientPlacement) => PoseRef) | null = null;
/** The world placement a caller asked to be held at, until asked again without the hold. */
const holding = shallowRef<PoseRef | null>(null);
/** A request that came before the data: applied as a cut once it loads. */
let pending: ClientPlacement | null = null;
/**
 * Seconds the drawn clock is ahead of the move's own: what it ran on during a hold, and what it had come to when a
 * move was re-aimed in flight. Kept until the move ends, so nothing the effects draw by the clock jumps on release or
 * as the camera changes course.
 */
let clockAhead = 0;
let loadingBase: string | undefined;
/** The last move started, kept so it can be played again while its style is tuned. */
let lastMove: { from: PoseRef; to: PoseRef } | null = null;
/** Where the sun stood when the move on show was planned from a camera in flight: it swings on from there. */
let sunLeft: Vec3 | null = null;
/** The site whose mark was drawn in the last frame, as "body/site"; null when none was. */
let marked: string | null = null;
/** Where that mark was on screen, as the canvas last saw it: what belongs to it in the interface stands there. */
const mark = shallowRef<SceneMark | null>(null);
/** Development: the move last planned, kept after it arrives so it can still be looked at. */
const shown = shallowRef<MoveContext | null>(null);
const windows = new WeakMap<MoveContext, { full: number; off: number } | null>();

function windowOf(ctx: MoveContext) {
    if (!windows.has(ctx)) windows.set(ctx, ftlWindow(ctx));
    return windows.get(ctx) ?? null;
}

const gone = new WeakMap<MoveContext, number | null>();

/** The share of a move at which its faster-than-light has gone from the screen; null when it never shows. */
function goneOf(ctx: MoveContext): number | null {
    if (!gone.has(ctx)) gone.set(ctx, ftlGone(ctx));
    return gone.get(ctx) ?? null;
}

const rushes = new WeakMap<MoveContext, ReturnType<typeof rushOver>>();

/** How fast a move is going at a number of seconds into it, as a share of the fastest it does. */
function rushAt(ctx: MoveContext, seconds: number): number {
    let over = rushes.get(ctx);
    if (!over) rushes.set(ctx, (over = rushOver(ctx)));
    return over(seconds);
}

const data = (): SceneData | null => pack.value?.data ?? null;

/** The camera as it is drawn this frame. */
function cameraState(): CameraState | null {
    const d = data();
    if (!d || !state.rest) return null;
    const ctx = move.value;
    if (state.mode === "move" && ctx) {
        const at = ctx.path.at(state.u * ctx.duration);
        // Only the drawing sees the extra clock, so effects stay alive during a hold.
        return clockAhead > 0 ? { ...at, t: at.t + clockAhead } : at;
    }
    return stillState(resolveShot(d.world, d.shots, state.rest, state.turns[state.rest.body] ?? 0));
}

/**
 * Where the sun stands this frame. At rest it is the sun of the place the camera is at, for the shot it is seen in. On a move it swings from the
 * place left to the place being gone to, eased so it starts and ends still. A move planned from a camera in flight
 * swings on from where the sun stood then, so the light does not jump when a move is re-aimed.
 */
function sunNow(): Vec3 | null {
    const d = data();
    if (!d || !state.rest) return null;
    // A shot may say where its own sun stands; the rest take the scene's usual.
    const of = (place: PoseRef) => {
        const own = d.shots.shots[place.shot]?.sun;
        return placeSun(placeFrame(d.world, place, state.turns[place.body] ?? 0), own?.height, own?.bearing);
    };
    const ctx = move.value;
    if (state.mode !== "move" || !ctx) return of(state.rest);
    return swingSun(sunLeft ?? of(ctx.from), of(ctx.to), state.u * state.u * (3 - 2 * state.u));
}

/** The style whose look the effects take: the move's, or the active one at rest. */
function styleOnShow(): Style | null {
    if (state.mode === "move" && move.value) return move.value.style;
    const d = data();
    return d ? findStyle(d.styles) : null;
}

function arrive(): void {
    const ctx = move.value;
    state.stasis = false;
    state.mode = "rest";
    if (ctx) state.rest = ctx.to;
    state.u = 1;
    clockAhead = 0;
}

function goto(to: PoseRef): void {
    const d = data();
    if (!d) return;
    resolveShot(d.world, d.shots, to);
    if (state.mode === "move") arrive();
    state.rest = to;
    state.mode = "rest";
    move.value = null;
}

/**
 * The place a camera in flight is leaving, for the move re-aimed from it. Between two bodies it is the end whose
 * body the camera is nearer, not the half of the move's time it is in: a trip is out of faster-than-light and over
 * the body it was going to long before its time is up, and the interface is up from then, so the player can ask
 * for another place on that body. Re-aimed from there the move stays on the body; counted as still leaving the far
 * one, it would be a trip to this body, which turns the body to face the arrival, under a camera that can see it.
 * The two ends of a move on one body are told apart by its half.
 */
function leavingOf(flying: MoveContext, at: Vec3, u: number): PoseRef {
    if (flying.from.body === flying.to.body) return u < 0.5 ? flying.from : flying.to;
    const gap = (centre: Vec3) => Math.hypot(at[0] - centre[0], at[1] - centre[1], at[2] - centre[2]);
    return gap(flying.a.centre) < gap(flying.b.centre) ? flying.from : flying.to;
}

/** Play a move to a placement, re-aimed from the camera's motion if one is already playing. */
function play(to: PoseRef): void {
    const d = data();
    if (!d || !state.rest) return;
    const flying = state.mode === "move" ? move.value : null;
    if (flying && state.u < 1) {
        if (samePose(flying.to, to)) return;
        const now = flying.path.at(state.u * flying.duration);
        const sun = sunNow();
        const clock = now.t + clockAhead;
        start(prepare(d, leavingOf(flying, now.pos, state.u), to, undefined, now, state.turns));
        sunLeft = sun;
        clockAhead = clock;
        return;
    }
    if (samePose(state.rest, to)) return;
    start(prepare(d, state.rest, to, undefined, undefined, state.turns));
}

function start(ctx: MoveContext): void {
    sunLeft = null;
    // The destination is turned to face the arrival now, while it is still a dot.
    state.turns = ctx.turns;
    state.rest = ctx.from;
    lastMove = { from: ctx.from, to: ctx.to };
    shown.value = ctx;
    move.value = ctx;
    state.mode = "move";
    state.u = 0;
    state.stasis = false;
    clockAhead = 0;
}

/** The hold: wait once faster-than-light is fully on, or before setting off on a trip that has none. */
function checkHold(): void {
    const to = holding.value;
    const ctx = move.value;
    if (!to) return;
    if (state.mode === "rest") {
        if (state.rest && samePose(state.rest, to)) holding.value = null;
        return;
    }
    if (state.stasis || !ctx || !samePose(ctx.to, to)) return;
    const window = windowOf(ctx);
    if (!window || (state.u >= window.full && state.u < window.off)) state.stasis = true;
}

function apply(to: ClientPlacement, how: ShowHow): void {
    if (!resolve) return;
    const target = resolve(to);
    holding.value = null;
    if (how.cut || !state.rest) {
        goto(target);
        return;
    }
    // Asking without a hold lets go of one.
    state.stasis = false;
    if (how.hold) holding.value = target;
    play(target);
    if (state.mode === "rest") holding.value = null;
    checkHold();
}

/** Go to a client placement. The last request wins; asking for where the scene is or is heading does nothing. */
function show(to: ClientPlacement, how: ShowHow = {}): void {
    // (Asking again without a hold is how a hold is let go of, so that still goes through.)
    if (sameClient(state.asked, to) && !how.hold && !state.stasis && !holding.value) return;
    state.asked = { ...to };
    // What stood by the mark of the place left is for that place: it goes now, not at the next frame.
    if (siteAsked() !== marked) mark.value = null;
    if (state.status !== "ready") {
        pending = { ...to };
        return;
    }
    apply(to, how);
}

/**
 * The site the client asked to be shown, as "body/site" in the world's terms. A placement that names none (the home
 * screens, a whole planet) has none, though the camera still looks at the planet through one of its sites.
 */
function siteAsked(): string | null {
    const asked = state.asked;
    if (!asked?.site || !resolve) return null;
    const place = resolve(asked);
    return place.site ? `${place.body}/${place.site}` : null;
}

/**
 * The site to mark on the ground in this frame, as "body/site": the one asked for, once the camera is there. Each
 * place has a mark of its own, and none is drawn while the camera is on its way from one place to another: the mark
 * of the place left goes as the move starts, and the mark of the place gone to comes as the camera arrives, in the
 * last MARK_LEAD seconds of the move. A move within one planet and a trip to another are the same in this. A mark
 * already drawn stays through a move that ends at its own place, another shot of it.
 */
function siteOnShow(): string | null {
    const wanted = siteAsked();
    if (!wanted) return null;
    const ctx = move.value;
    if (state.mode !== "move" || !ctx || wanted === marked) return wanted;
    return !state.stasis && (1 - state.u) * ctx.duration <= MARK_LEAD ? wanted : null;
}

/** Advance the camera by the seconds since the last frame, and give what to draw. */
function frame(seconds: number): { camera: CameraState; style: Style; turns: Record<string, number>; sun: Vec3; site: string | null; bound: string | null } | null {
    const ctx = move.value;
    if (state.mode === "move" && ctx) {
        if (state.stasis) clockAhead += seconds;
        else {
            state.u = Math.min(1, state.u + seconds / Math.max(1e-6, ctx.duration));
            checkHold();
            if (state.u >= 1 && !state.stasis) arrive();
        }
    }
    const camera = cameraState();
    const style = styleOnShow();
    const sun = sunNow();
    // The body a playing move is going to, so the stage can read its planet in from the start of the move.
    const bound = state.mode === "move" && move.value ? move.value.to.body : null;
    marked = camera && style && sun ? siteOnShow() : null;
    return camera && style && sun ? { camera, style, turns: state.turns, sun, site: marked, bound } : null;
}

/**
 * End the move on show without playing it: the camera is put where the move was going, as the last frame of the
 * move would leave it. A move asked to be held goes no further than its hold, and waits there for its caller as it
 * would have. For when no frames can come to play the move. Nothing at rest or while held.
 */
function skip(): void {
    const ctx = move.value;
    if (state.mode !== "move" || !ctx || state.stasis) return;
    const window = holding.value && samePose(ctx.to, holding.value) ? windowOf(ctx) : null;
    if (window && state.u < window.full) {
        state.u = window.full;
        checkHold();
        if (state.stasis) return;
    }
    arrive();
}

/**
 * What the scene reports: worked out from the camera's real state.
 *
 * `travelling` says faster-than-light stands between the camera and where it is going. It is true for a move on
 * which the effect shows (its level reaches FTL_SHOWS somewhere), from the start of the move until the effect has
 * gone for good: the way out before the effect shows, the effect coming up, staying on and fading all count, so
 * that nothing is drawn over a trip between setting off and coming out of faster-than-light. It has gone where its
 * level last stands above a thousandth, so the fade out counts to its end; on a trip whose effect comes fully on
 * that is the window's `off`, where the phase turns to "arriving" and the camera is only settling in. A move on
 * which it never shows (within one body, between its sites, or between bodies too close to line up) is never
 * travelling.
 *
 * `rush` is how fast it is going, as a share of the fastest it does, on a trip that goes through faster-than-light.
 */
const report = computed<{ to: ClientPlacement | null; phase: DirectorPhase; approach: number; travelling: boolean; rush?: number }>(() => {
    const to = state.asked;
    if (state.status !== "ready" || !state.rest) return { to, phase: "moving", approach: 0, travelling: false };
    const ctx = move.value;
    if (state.mode === "rest" || !ctx) return { to, phase: "arrived", approach: 1, travelling: false };
    const approach = approachOf(ctx, state.u);
    const clears = goneOf(ctx);
    const travelling = clears !== null && state.u < clears;
    const rush = clears === null ? 0 : rushAt(ctx, state.u * ctx.duration);
    if (state.stasis) return { to, phase: "held", approach, travelling, rush };
    const window = windowOf(ctx);
    return { to, phase: window && state.u >= window.off ? "arriving" : "moving", approach, travelling, rush };
});

/**
 * How far the camera has come in on what it is heading for, 0 at the start of the move and 1 there: the ratio of
 * its distances to the shot's target, in log terms, so it follows the zoom as the eye sees it. A move that hardly
 * changes the distance is counted by time.
 */
function approachOf(ctx: MoveContext, u: number): number {
    const at = ctx.path.at(u * ctx.duration).pos;
    const gap = (p: readonly number[]) => Math.hypot(p[0] - ctx.b.target[0], p[1] - ctx.b.target[1], p[2] - ctx.b.target[2]);
    const [from, to, now] = [gap(ctx.start.pos), gap(ctx.b.pos), gap(at)];
    if (!(from > 0 && to > 0 && now > 0) || Math.abs(Math.log(from / to)) < 0.05) return u;
    return Math.min(1, Math.max(0, Math.log(from / now) / Math.log(from / to)));
}

/** Start using the pack's planets folder at this base URL, or stop with none. */
async function use(base: string | undefined): Promise<void> {
    if (base === loadingBase) return;
    loadingBase = base;
    reset();
    if (!base) return;
    state.status = "loading";
    try {
        const loaded = await loadPlanetPack(base);
        if (loadingBase !== base) return;
        pack.value = loaded;
        resolve = placementResolver(loaded.data.world, loaded.placements);
        const firstShot = loaded.data.shots.shots.landing ? "landing" : Object.keys(loaded.data.shots.shots)[0];
        state.rest = resolve({ shot: firstShot, body: "home" });
        state.status = "ready";
        if (pending) apply(pending, { cut: true });
        pending = null;
    } catch (error) {
        if (loadingBase !== base) return;
        console.warn("The planet scene could not start; the still pictures are used instead.", error);
        state.status = "failed";
    }
}

function reset(): void {
    pack.value = null;
    move.value = null;
    resolve = null;
    holding.value = null;
    pending = null;
    lastMove = null;
    shown.value = null;
    sunLeft = null;
    clockAhead = 0;
    marked = null;
    mark.value = null;
    Object.assign(state, { status: "off", rest: null, mode: "rest", u: 0, stasis: false, turns: {}, asked: null });
}

/** Whether two client placements land on the same world body. False when they cannot be told. */
function sameWorldBody(a: ClientPlacement | null | undefined, b: ClientPlacement | null | undefined): boolean {
    if (!a || !b || !resolve) return false;
    return resolve(a).body === resolve(b).body;
}

export const planetDirector = {
    /** Usable as the scene: loading or ready. Off or failed means the still pictures are used. */
    usable: computed(() => state.status === "loading" || state.status === "ready"),
    ready: computed(() => state.status === "ready"),
    /** Moving, held or loading: the canvas draws at full rate. */
    busy: computed(() => state.mode === "move"),
    report,
    pack: computed(() => pack.value),
    /** What the canvas is drawn under: another pack is another canvas, and so is one that was renewed. */
    canvasKey: computed(() => pack.value && `${pack.value.base}#${renewals.value}`),
    use,
    show,
    frame,
    skip,
    sameWorldBody,
    /**
     * Where the mark of the site on show is on screen, for what the interface draws beside it. Null while no mark is
     * drawn: none asked for, the camera on its way to another place, or the site out of sight.
     */
    mark: computed<SceneMark | null>(() => mark.value),
    /** The canvas saying where it drew the mark in the frame just drawn, or that it drew none to be seen. */
    sawMark(seen: SceneMark | null): void {
        const was = mark.value;
        const same = seen && was ? Math.abs(seen.x - was.x) < 1e-5 && Math.abs(seen.y - was.y) < 1e-5 && Math.abs(seen.radius - was.radius) < 1e-5 : seen === was;
        if (!same) mark.value = seen;
    },
    /** Have the canvas made anew, as what it had on the graphics card is gone. The camera stays as it is. */
    renew(): void {
        renewals.value++;
    },
    /** The scene cannot be drawn here (no WebGL, or the 3D code failed to load): fall back to the still pictures. */
    fail(reason: unknown): void {
        console.warn("The planet scene cannot be drawn; the still pictures are used instead.", reason);
        state.status = "failed";
    },
    /** Development: the move last planned, playing or arrived, for drawing how it goes. Null until a move is made. */
    shownMove: computed<MoveContext | null>(() => shown.value),
    /** Development: how far through that move the camera is, 0 to 1. It changes every frame of a move. */
    progress: computed(() => (state.mode === "move" ? state.u : 1)),
    /** Development: the world body on show: the one the camera rests at, or the one a playing move is going to. */
    body: computed<string | null>(() => (state.mode === "move" && move.value ? move.value.to.body : (state.rest?.body ?? null))),
    /** Development: the camera styles the pack gave. */
    styles: computed<StylesFile | null>(() => pack.value?.data.styles ?? null),
    /**
     * Development: use these camera styles from the next move on. Nothing is written to the pack. Gives the problems
     * that make them unusable, in which case they are not taken.
     */
    setStyles(styles: StylesFile): string[] {
        const loaded = pack.value;
        if (!loaded) return [];
        const problems = validate({ ...loaded.data, styles }).filter((problem) => problem.startsWith("styles:"));
        // Set in place: the pack itself has not changed, so nothing that watches it has the world to build again.
        if (problems.length === 0) loaded.data.styles = styles;
        return problems;
    },
    /**
     * Development: plan the move that is playing again from where the camera is and how it is moving, in the styles
     * now in use, so a change to them is seen at once. Nothing if no move is playing.
     */
    restyle(): void {
        const d = data();
        const flying = state.mode === "move" ? move.value : null;
        if (!d || !flying || state.u >= 1) return;
        const again = lastMove;
        const sun = sunNow();
        const now = flying.path.at(state.u * flying.duration);
        const clock = now.t + clockAhead;
        start(prepare(d, flying.from, flying.to, undefined, now, state.turns));
        sunLeft = sun;
        clockAhead = clock;
        // Still the same move, to play again from where it first set off.
        lastMove = again;
    },
    /** Development: play the last move again from where it set off, in the styles now in use. */
    replay(): void {
        if (!lastMove || !data()) return;
        const { from, to } = lastMove;
        goto(from);
        play(to);
    },
    /** Forget the pack and everything shown. */
    forget: () => {
        loadingBase = undefined;
        reset();
    },
    /** For tests: take data directly, with no fetching. */
    useLoaded(loaded: PlanetPack): void {
        reset();
        loadingBase = loaded.base;
        pack.value = loaded;
        resolve = placementResolver(loaded.data.world, loaded.placements);
        state.rest = resolve({ shot: loaded.data.shots.shots.landing ? "landing" : Object.keys(loaded.data.shots.shots)[0], body: "home" });
        state.status = "ready";
    },
};
