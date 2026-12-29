// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The camera rig: the world, its shots, and a move planned between two of them. Pure functions of data and time;
// no DOM, Vue or three.js, so it can be tested on its own.

import { planCurve } from "./curves";
import { fliesBackwards, planMove } from "./move";
import { joinTrip, shedSpeed } from "./reaim";
import type { InFlight } from "./reaim";
import type { Body, CameraMotion, CameraState, MoveContext, Navigation, Pose, PoseRef, SceneData, ShotsFile, Site, Solid, Style, StylesFile, Vec3, World } from "./types";
import { add, cross, norm, scale, sub } from "./vec";

const RAD = Math.PI / 180;

/** The shot the client asks for as a mission starts. The move onto it is the push-in, which a style may give a pace of its own. */
export const START_SHOT = "drop";

export function findBody(world: World, bodyId: string): Body {
    const body = world.bodies.find((b) => b.id === bodyId);
    if (!body) throw new Error(`Unknown body '${bodyId}'`);
    return body;
}

/** A body's position in the world: its map position times the world's spread. */
export function worldPosition(world: World, body: Body): Vec3 {
    return scale(body.position, world.spread ?? 1);
}

/** Unit direction from a body's centre through a place on it, with the body turned by `turn` radians about its axis. */
export function siteDirection(site: Pick<Site, "lat" | "lon"> | undefined, turn = 0): Vec3 {
    const lat = (site?.lat ?? 0) * RAD;
    const lon = (site?.lon ?? 0) * RAD + turn;
    return [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
}

/** The axes a shot is written in at a site: z out through it, y north, x east. */
export function siteFrame(site: Pick<Site, "lat" | "lon"> | undefined, turn = 0): { x: Vec3; y: Vec3; z: Vec3 } {
    const z = siteDirection(site, turn);
    const east = cross([0, 1, 0], z);
    const x: Vec3 = Math.hypot(...east) > 1e-6 ? norm(east) : [1, 0, 0];
    return { x, y: cross(z, x), z };
}

function findSite(body: Body, siteId: string | undefined): Site | undefined {
    if (!siteId) return undefined;
    const site = body.sites?.find((s) => s.id === siteId);
    if (!site) throw new Error(`Body '${body.id}' has no site '${siteId}'`);
    return site;
}

/** The axes at the place a pose is of (z out of the body through its site, y north, x east), with the body turned by `turn`. */
export function placeFrame(world: World, ref: Pick<PoseRef, "body" | "site">, turn = 0): { x: Vec3; y: Vec3; z: Vec3 } {
    return siteFrame(findSite(findBody(world, ref.body), ref.site), turn);
}

/** A shot of a body placed in the world, with the body turned by `turn` radians (its sites turn with it). */
export function resolveShot(world: World, shots: ShotsFile, ref: PoseRef, turn = 0): Pose {
    const shot = shots.shots[ref.shot];
    if (!shot) throw new Error(`Unknown shot '${ref.shot}'`);
    const body = findBody(world, ref.body);
    const frame = siteFrame(findSite(body, ref.site), turn);
    const centre = worldPosition(world, body);
    const place = (v: Vec3): Vec3 => add(centre, scale(add(add(scale(frame.x, v[0]), scale(frame.y, v[1])), scale(frame.z, v[2])), body.radius));
    return { ...ref, centre, radius: body.radius, pos: place(shot.position), target: place(shot.target), fov: shot.fov ?? 40, roll: shot.roll ?? 0, hero: shot.hero ?? [0, 0] };
}

/**
 * How far to turn the body being travelled to so that its shot faces the camera coming in from `comingFrom` (or,
 * for a camera flying backwards, faces away from it). Only ever about the body's axis; nobody sees it, as the body
 * is a dot when the trip starts.
 */
export function arrivalTurn(world: World, shots: ShotsFile, comingFrom: Vec3, to: PoseRef, farSide = false): number {
    const unturned = resolveShot(world, shots, to);
    const shotSide = sub(unturned.pos, unturned.centre);
    const back = sub(comingFrom, unturned.centre);
    if (Math.hypot(back[0], back[2]) < 1e-9) return 0;
    return Math.atan2(back[0], back[2]) - Math.atan2(shotSide[0], shotSide[2]) + (farSide ? Math.PI : 0);
}

/** A camera at rest on a pose. */
export function restOn(pose: Pose): CameraMotion {
    return { pos: pose.pos, vel: [0, 0, 0], target: pose.target, targetVel: [0, 0, 0], fov: pose.fov, roll: pose.roll, hero: pose.hero };
}

/** A still camera as a full state with no effects. */
export function stillState(camera: Pick<CameraMotion, "pos" | "target" | "fov" | "roll" | "hero">): CameraState {
    return { ...camera, vel: [0, 0, 0], targetVel: [0, 0, 0], kick: 0, lean: 0, shake: [0, 0, 0], shakeLevel: 0, ftl: 0, heading: [0, 0, 1], speed: 0, u: 0, t: 0 };
}

export function navigationOf(from: PoseRef, to: PoseRef): Navigation {
    if (from.body !== to.body) return "travel";
    return (from.site ?? "") === (to.site ?? "") ? "view" : "site";
}

export function findStyle(styles: StylesFile, styleId?: string): Style {
    const id = styleId ?? styles.active;
    const style = styles.styles.find((s) => s.id === id);
    if (!style) throw new Error(`Unknown style '${id}'`);
    return style;
}

const above0 = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

// Where a style keeps how much slower its push-in is: beside the pace of the planner that plays it.
const startSlowerIn = (style: Style): { name: string; value: unknown } =>
    style.planner === "curves" ? { name: "curve.startSlower", value: style.curve?.startSlower } : { name: "startSlower", value: style.startSlower };

/**
 * How many times longer than the style would make it a move takes: the style's `startSlower` for the push-in, which
 * is a move that ends on the start shot from elsewhere on the same body. 1 for every other move, a trip from another
 * body that ends on that shot among them, and where the style has no such number it can use.
 */
export function slowerFor(style: Style, from: PoseRef, to: PoseRef): number {
    const { value } = startSlowerIn(style);
    return to.shot === START_SHOT && navigationOf(from, to) !== "travel" && above0(value) ? value : 1;
}

/** What the camera must not pass through. A nebula in the world's data is not drawn, and is nothing to steer round. */
export function solidsOf(world: World): Solid[] {
    return world.bodies.filter((body) => body.kind !== "nebula").map((body) => ({ id: body.id, position: worldPosition(world, body), radius: body.radius }));
}

/**
 * Plan a move in the active style (or `styleId`). `start` is the camera in flight for a move re-aimed mid-way, with
 * its effects as they were drawn; without it the camera starts at rest on `from`. A camera in flight sheds its speed
 * and its faster-than-light into the new move, which starts from where it comes to rest (see reaim.ts).
 * `turns` is how far each body is already turned. A trip to another body turns that body to face the arrival; the
 * turns in force for the move are returned with it. The push-in onto the start shot is slowed by the style's
 * `startSlower` (see slowerFor).
 */
export function prepare(data: SceneData, from: PoseRef, to: PoseRef, styleId?: string, start?: InFlight, turns: Record<string, number> = {}): MoveContext {
    const { world, shots, styles } = data;
    const a = resolveShot(world, shots, from, turns[from.body] ?? 0);
    const style = findStyle(styles, styleId);
    const solids = solidsOf(world);
    const shed = start ? shedSpeed(start, solids, style) : null;
    const began = shed?.rest ?? restOn(a);
    const navigation = navigationOf(from, to);
    const curves = style.planner === "curves";
    const backwards = !curves && navigation === "travel" && fliesBackwards(began, worldPosition(world, findBody(world, to.body)), solids, style);
    const inForce = navigation === "travel" ? { ...turns, [to.body]: arrivalTurn(world, shots, began.pos, to, backwards) } : turns;
    const b = resolveShot(world, shots, to, inForce[to.body] ?? 0);
    const slower = slowerFor(style, from, to);
    const plan = (start: CameraMotion) => (curves ? planCurve(start, b, solids, style, slower) : planMove(start, b, solids, style, slower));
    const fresh = plan(began);
    const joined = shed ? joinTrip(shed.rest, b, solids, style, plan) : null;
    const planned = joined && joined.duration < fresh.duration ? joined : fresh;
    const path = shed ? shed.into(planned) : planned;
    return { style, navigation, from, to, a, b, start: start ?? began, reaimed: start !== undefined, turns: inForce, path, duration: path.duration };
}

/**
 * A move's faster-than-light level at a time. Sampling a whole move for it is done as the move starts, in the frame
 * the player clicked in, so the level is taken from the path alone where the planner can give it: working out the
 * whole camera hundreds of times for one number of it took tens of milliseconds there.
 */
function ftlLevelOf(ctx: MoveContext): (t: number) => number {
    const path = ctx.path;
    const alone = path.ftl?.bind(path);
    return alone ?? ((t) => path.at(t).ftl);
}

/**
 * When a move's faster-than-light is fully on and when it has gone off, as shares of the move; null for a move
 * that has none. Read by sampling the move.
 */
export function ftlWindow(ctx: MoveContext, samples = 240): { full: number; off: number } | null {
    let full = -1;
    let off = -1;
    const levelAt = ftlLevelOf(ctx);
    for (let i = 0; i <= samples; i++) {
        const level = levelAt((i / samples) * ctx.duration);
        if (full < 0 && level >= 0.99) full = i;
        if (level > 0.001) off = i;
    }
    return full < 0 ? null : { full: full / samples, off: off / samples };
}

/**
 * From this level up, of 1 at its fullest, a move counts as having faster-than-light on screen. A trip between bodies
 * brings the effect fully on, so this only decides for a move on which it stays faint. Set by reckoning, not by eye.
 */
export const FTL_SHOWS = 0.05;

/**
 * Where a move's faster-than-light has gone from the screen for good, as a share of the move: where its level last
 * stands above a thousandth, the same measure as the window's `off`. Null for a move on which it never shows. A move
 * whose faster-than-light shows without ever coming fully on has no window, and still has this. Read by sampling the
 * move.
 */
export function ftlGone(ctx: MoveContext, samples = 240): number | null {
    let shows = false;
    let last = -1;
    const levelAt = ftlLevelOf(ctx);
    for (let i = 0; i <= samples; i++) {
        const level = levelAt((i / samples) * ctx.duration);
        if (level >= FTL_SHOWS) shows = true;
        if (level > 0.001) last = i;
    }
    return shows ? last / samples : null;
}

/** Problems that make the data unusable, as sentences. Empty when it can be used. */
export function validate(data: SceneData): string[] {
    const problems: string[] = [];
    const { world, shots, styles } = data;
    const vec = (v: unknown, size: number) => Array.isArray(v) && v.length === size && v.every((x) => typeof x === "number" && Number.isFinite(x));
    const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
    const ids = new Set<string>();
    if (!Array.isArray(world?.bodies) || world.bodies.length === 0) problems.push("world: needs a non-empty 'bodies' list");
    else {
        if (world.spread !== undefined && !(world.spread > 0)) problems.push("world: spread must be above 0");
        if (!Array.isArray(world.groups)) problems.push("world: needs a 'groups' list");
        for (const body of world.bodies) {
            if (!body.id || ids.has(body.id)) problems.push(`world: a body has a missing or repeated id '${body.id}'`);
            ids.add(body.id);
            if (!vec(body.position, 3)) problems.push(`world: body '${body.id}' needs position [x, y, z]`);
            if (!(body.radius > 0)) problems.push(`world: body '${body.id}' needs a radius above 0`);
            const siteIds = new Set<string>();
            for (const site of body.sites ?? []) {
                if (!site.id || siteIds.has(site.id)) problems.push(`world: body '${body.id}' has a site with a missing or repeated id`);
                siteIds.add(site.id);
                if (!num(site.lat) || !num(site.lon)) problems.push(`world: site '${site.id}' on '${body.id}' needs lat and lon`);
            }
        }
        if (!world.home || !ids.has(world.home)) problems.push(`world: home '${world.home}' is not a body`);
    }
    const shotIds = Object.keys(shots?.shots ?? {});
    if (shotIds.length === 0) problems.push("shots: needs at least one shot");
    for (const id of shotIds) {
        const shot = shots.shots[id];
        if (!vec(shot.position, 3) || !vec(shot.target, 3)) problems.push(`shots: '${id}' needs position and target [x, y, z]`);
        if (shot.hero !== undefined && !vec(shot.hero, 2)) problems.push(`shots: '${id}' hero must be [x, y]`);
        if (shot.fov !== undefined && !(shot.fov > 1 && shot.fov < 170)) problems.push(`shots: '${id}' fov must be between 1 and 170`);
        if (shot.sun !== undefined) {
            const { height, bearing } = shot.sun ?? {};
            if (typeof shot.sun !== "object" || shot.sun === null) problems.push(`shots: '${id}' sun must be { height, bearing }`);
            else if (height !== undefined && !(num(height) && height >= -90 && height <= 90)) problems.push(`shots: '${id}' sun height must be between -90 and 90`);
            else if (bearing !== undefined && !num(bearing)) problems.push(`shots: '${id}' sun bearing must be a number`);
        }
    }
    if (!Array.isArray(styles?.styles) || styles.styles.length === 0) {
        problems.push("styles: needs a non-empty 'styles' list");
        return problems;
    }
    const active = styles.styles.find((s) => s.id === styles.active);
    if (!active) problems.push(`styles: active '${styles.active}' is not a style`);
    // Only the style that plays is checked in depth: the others are never used by the client.
    if (active) problems.push(...styleProblems(active));
    return problems;
}

/**
 * Settings that are wrong but can be done without, as sentences. Each is ignored, as if it had been left out, and
 * the data is used all the same. Empty when there are none. Only the style that plays is looked at, as in validate.
 */
export function ignoredSettings(data: SceneData): string[] {
    const active = data.styles.styles.find((s) => s.id === data.styles.active);
    if (!active) return [];
    const { name, value } = startSlowerIn(active);
    return value === undefined || above0(value) ? [] : [`styles: '${active.id}' ${name} must be above 0`];
}

function styleProblems(style: Style): string[] {
    const problems: string[] = [];
    const name = `styles: '${style.id}'`;
    const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
    const need = (label: string, ok: boolean) => {
        if (!ok) problems.push(`${name} ${label}`);
    };
    const handles = (h: unknown) => Array.isArray(h) && h.length === 4 && h.every(num) && h[0] >= 0 && h[0] <= 1 && h[2] >= 0 && h[2] <= 1;
    if (style.planner === "curves") {
        const c = style.curve;
        need("needs its curve settings", !!c);
        if (c) {
            for (const key of ["pace", "turnLimit", "settle", "dropAt"] as const) need(`curve.${key} must be above 0`, num(c[key]) && c[key] > 0);
            for (const key of ["boost", "turnBoost"] as const) need(`curve.${key} must be 1 or more`, num(c[key]) && c[key] >= 1);
            for (const key of ["hold", "lockOn"] as const) need(`curve.${key} must be 0 or more`, num(c[key]) && c[key] >= 0);
            for (const key of ["bank", "bankNear"] as const) need(`curve.${key} must be a number`, num(c[key]));
            need("curve.easing must be four numbers with x1 and x2 in 0..1", handles(c.easing));
            need("curve.turn must be four numbers with x1 and x2 in 0..1", handles(c.turn));
        }
    } else {
        for (const key of ["pace", "arc", "swing", "swingWithin", "swingFar"] as const) need(`${key} must be above 0`, num(style[key]) && style[key] > 0);
        for (const key of ["swingEase", "lift", "faceTravel", "momentum"] as const) need(`${key} must be 0 or more`, num(style[key]) && style[key] >= 0);
        need("backwards must be true or false", typeof style.backwards === "boolean");
        need(
            "landing needs slower (1 or more) and from (0 to 0.95)",
            num(style.landing?.slower) && style.landing.slower >= 1 && num(style.landing?.from) && style.landing.from >= 0 && style.landing.from <= 0.95
        );
        need("linger needs seconds and beyond", num(style.linger?.seconds) && num(style.linger?.beyond) && style.linger.beyond > 0);
    }
    need("shortest must be above 0", num(style.shortest) && style.shortest > 0);
    need("clearance must be above 0", num(style.clearance) && style.clearance > 0);
    need("lean must be a number", num(style.lean));
    need("ftl needs fadeIn and fadeOut", num(style.ftl?.fadeIn) && num(style.ftl?.fadeOut));
    for (const key of ["lensKick", "shake"] as const) need(`${key} needs 'from' and a larger 'full'`, num(style[key]?.from) && num(style[key]?.full) && style[key].full > style[key].from);
    need("streaks needs opacity, count and length", num(style.streaks?.opacity) && num(style.streaks?.count) && num(style.streaks?.length));
    need(
        "wisps colours must be #rrggbb",
        [style.wisps?.color, style.wisps?.sparkColor].every((c) => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c))
    );
    need(
        "distortion needs its eight strengths",
        ["stretch", "smear", "split", "shimmer", "ripple", "tint", "flash", "glitch"].every((key) => num(style.distortion?.[key as keyof Style["distortion"]]))
    );
    need(
        "mosaic needs its numbers",
        ["opacity", "cells", "speed", "fill", "even", "outline", "moments", "chains"].every((key) => num(style.mosaic?.[key as keyof Style["mosaic"]]))
    );
    need("vignette needs edges and centre", num(style.vignette?.edges) && num(style.vignette?.centre));
    return problems;
}
