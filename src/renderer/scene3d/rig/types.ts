// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The shapes of the planet scene's data files (served from the branding pack) and of what the rig makes of them.
// Distances are in world units; a planet's radius is its own size in those units.

export type Vec3 = [number, number, number];
export type Vec2 = [number, number];

// ---- world.json ----

export type BodyKind = "planet" | "system" | "nebula" | "black-hole";

/** A named place on a body's surface. */
export interface Site {
    id: string;
    name: string;
    /** Degrees north of the equator. */
    lat: number;
    /** Degrees east of the body's reference direction (world +z). */
    lon: number;
}

export interface Body {
    id: string;
    name: string;
    kind: BodyKind;
    group: string;
    /** Map position; times the world's spread gives the world position. */
    position: Vec3;
    radius: number;
    sites?: Site[];
}

export interface Group {
    id: string;
    name: string;
    color: string;
}

export interface World {
    /** Map positions are multiplied by this; planet radii are not. */
    spread?: number;
    /** The body behind the client's ordinary screens. */
    home: string;
    groups: Group[];
    bodies: Body[];
}

// ---- shots.json ----

export interface Shot {
    label?: string;
    /** Camera position in body radii, in the axes of the site looked at: z out through the site, y north, x east. */
    position: Vec3;
    /** The point looked at, in the same units and axes. */
    target: Vec3;
    /** Vertical field of view, degrees. */
    fov?: number;
    /** Roll about the line of sight, degrees. */
    roll?: number;
    /** Where the target sits on screen: [0,0] the middle, [-1,0] the left edge, [0,1] the top edge. */
    hero?: Vec2;
    /**
     * Where the sun stands for this shot, in place of the scene's usual: degrees above the horizon at the site looked
     * at, and degrees round its compass from north towards west. A shot that looks across ground far from its site,
     * or wants long shadows, sets its own. Either may be left out.
     */
    sun?: { height?: number; bearing?: number };
}

export interface ShotsFile {
    shots: Record<string, Shot>;
}

// ---- styles.json ----

/** view: another shot of the same place. site: another place on the same body. travel: another body. */
export type Navigation = "view" | "site" | "travel";

/** An effect that comes on between two levels of whatever drives it. */
export interface Ramp {
    from: number;
    full: number;
}

/**
 * The curves planner's settings. Its measure of a move is how much the picture changes: a radian of turning, or
 * the distance to the nearest planet changing by a factor of e, each count as one.
 */
export interface CurveStyle {
    /** The most the picture may change in a second at plain pace. */
    pace: number;
    /** Fastest view turn near a planet, degrees a second. */
    turnLimit: number;
    /** Easing over the whole move, as CSS cubic-bezier handles. */
    easing: [number, number, number, number];
    /** Easing of the opening turn of a trip between planets. */
    turn: [number, number, number, number];
    /** How much faster than turnLimit the view may turn once far from any planet. */
    turnBoost: number;
    /** Seconds at the end of the opening turn that are stretched out so the view settles onto the line. */
    lockOn: number;
    /** Degrees of bank into a turn at turnLimit, for moves on one planet. */
    bankNear: number;
    /** Degrees of bank into a turn at turnLimit, for trips between planets. */
    bank: number;
    /** How many times faster than plain pace the crossing goes. */
    boost: number;
    /** Least seconds the crossing holds its boosted pace. */
    hold: number;
    /** How many times slower than plain pace the settle onto the shot goes. */
    settle: number;
    /** Where the crossing ends, as a multiple of the shot's own distance from its planet. */
    dropAt: number;
    /** How many times longer the push-in onto the start shot takes than the pace would make it. Left out, or 1, for no change. */
    startSlower?: number;
}

/**
 * How moves feel. The flyto planner (the default) reads the top-level numbers; the curves planner reads `curve`.
 * Each has a `startSlower` beside its own pace, for the one move that ends on the start shot (see prepare).
 */
export interface Style {
    planner?: "flyto" | "curves";
    curve?: CurveStyle;
    id: string;
    label: string;
    /** Seconds per unit of the move's size (a factor of e in distance, or a radian of swing). */
    pace: number;
    /** Least seconds for any move. */
    shortest: number;
    /** The flyto planner's own: how many times longer the push-in onto the start shot takes than the pace would make it. Left out, or 1, for no change. */
    startSlower?: number;
    /** How far the camera pulls back to cross between planets. */
    arc: number;
    /** Fastest swing near a planet, degrees a second. */
    swing: number;
    /** Seconds for a swing to reach full speed and to die away. */
    swingEase: number;
    /** 0..1: how much a crossing's swings keep building towards their top speed. */
    swingBuild?: number;
    /** Fastest swing once well clear of a planet, degrees a second. */
    swingFar: number;
    /** The distance within which the camera swings round its subject. */
    swingWithin: number;
    /** 0..1: how far round the camera turns to face its travel on a crossing. */
    faceTravel: number;
    /** Whether a crossing may be flown looking backwards when that is the shorter swing. */
    backwards: boolean;
    /** How much further out the camera goes mid-swing round one planet, per half circle. */
    lift: number;
    /** Seconds faster-than-light takes to come on and to go off. */
    ftl: { fadeIn: number; fadeOut: number };
    /** Extra seconds per tenfold of distance beyond `beyond`, spent mid-crossing. */
    linger: { seconds: number; beyond: number };
    /** A slower landing: from share `from` the pace falls to `slower` times slower; `settle` is a least time for the last stretch. */
    landing: { slower: number; from: number; settle?: number };
    /** Seconds over which a moving camera's own velocity is let go of as a new move takes over: how long a camera re-aimed in flight runs on, less near a planet. */
    momentum: number;
    /** Least height above any surface, in radii, unless an end of the move is lower. */
    clearance: number;
    /** Faster-than-light lines: brightness, how many (up to 4000), and length in world units. */
    streaks: { opacity: number; count: number; length: number };
    /** Smoke slivers in faster-than-light: strength and colour of the main ones and of the sparks, edge softness, thickness. */
    wisps: { opacity: number; color: string; sparks: number; sparkColor: string; edge: number; thickness: number };
    /** How much the finished picture is bent in faster-than-light, each 0..1. */
    distortion: { stretch: number; smear: number; split: number; shimmer: number; ripple: number; tint: number; flash: number; glitch: number };
    /** The sky of cells lit in faster-than-light: strength, cell count, sweep speed, fill, evenness, outline, and how often single cells and chains light after the sweep. */
    mosaic: { opacity: number; cells: number; speed: number; fill: number; even: number; outline: number; moments: number; chains: number };
    /** Darkening of the view's edges or its middle in faster-than-light, each 0..1. */
    vignette: { edges: number; centre: number };
    /** Degrees the lens widens with speed. */
    lensKick: Ramp & { degrees: number };
    /** Shake from speeding up or slowing down while fast. */
    shake: Ramp & { degrees: number; frequency: number };
    /** Degrees of roll per degree a second of sideways swing. */
    lean: number;
}

export interface StylesFile {
    /** The style every move is made in. */
    active: string;
    styles: Style[];
}

/** The three data files the scene runs on. */
export interface SceneData {
    world: World;
    shots: ShotsFile;
    styles: StylesFile;
}

// ---- what the rig produces ----

/** A shot of a body, at a site on it or at its reference direction. */
export interface PoseRef {
    shot: string;
    body: string;
    site?: string;
}

/** A shot placed in the world. */
export interface Pose extends PoseRef {
    centre: Vec3;
    radius: number;
    pos: Vec3;
    target: Vec3;
    fov: number;
    roll: number;
    hero: Vec2;
}

/** What the camera is doing at one moment: enough to plan a move from it. */
export interface CameraMotion {
    pos: Vec3;
    vel: Vec3;
    target: Vec3;
    targetVel: Vec3;
    fov: number;
    roll: number;
    hero: Vec2;
}

/** A camera at rest: where a move ends. */
export type CameraRest = Pick<CameraMotion, "pos" | "target" | "fov" | "roll" | "hero">;

/** The camera at one moment of a move, with the effects its motion produces. */
export interface CameraState extends CameraMotion {
    /** Degrees added to fov by speed. */
    kick: number;
    /** Degrees of roll from leaning and banking. */
    lean: number;
    /** Yaw, pitch and roll shake, degrees. */
    shake: Vec3;
    shakeLevel: number;
    /** 0..1: how far into faster-than-light. */
    ftl: number;
    /** Unit direction of travel; meaningless at speed 0. */
    heading: Vec3;
    speed: number;
    /** Share of the move done. */
    u: number;
    /** Seconds into the move. */
    t: number;
}

export interface CameraPath {
    duration: number;
    at(t: number): CameraState;
    /**
     * The faster-than-light level alone at a time, the same number as `at(t).ftl`, for a planner that can give it
     * without working out the whole camera. Whoever only needs the level asks here first.
     */
    ftl?(t: number): number;
}

/** Something the camera must not fly through. */
export interface Solid {
    id: string;
    position: Vec3;
    radius: number;
}

/** A planned move, ready to sample. */
export interface MoveContext {
    style: Style;
    navigation: Navigation;
    from: PoseRef;
    to: PoseRef;
    a: Pose;
    b: Pose;
    /** The camera when the move was planned: at rest on `a`, or in flight if re-aimed. */
    start: CameraMotion;
    reaimed: boolean;
    path: CameraPath;
    duration: number;
    /** How far each body is turned about its axis during the move, radians by body id. */
    turns: Record<string, number>;
}
