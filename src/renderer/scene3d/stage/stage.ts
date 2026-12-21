// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The 3D view: draws the world and points a camera at it. It knows nothing of shots or moves; each frame it is
// handed a camera state and the style whose look the effects take.

import * as THREE from "three";
import { worldPosition } from "../rig";
import type { Body, CameraState, Style, Vec3, World } from "../rig";
import { cellsRound } from "./cells";
import { wantedPlanets } from "./planet/choose";
import { makeDecoder } from "./planet/decode";
import { UPLOAD_BUDGET, buildPlanet, disposeMaps, loadPlanet, textureCap, uploadMaps } from "./planet/planet";
import type { FullPlanet, PlanetData, PlanetMaps } from "./planet/planet";
import { seedFrom, seeded } from "./seeded";
import { SiteMarks } from "./siteMark";
import {
    BEND_FRAGMENT,
    BEND_VERTEX,
    CHAIN_FRAGMENT,
    CHAIN_HALF_WIDTH,
    CHAIN_TURN,
    CHAIN_VERTEX,
    CHAIN_WALLS_FEWEST,
    CHAIN_WALLS_MOST,
    HAZE_FRAGMENT,
    HAZE_VERTEX,
    MOSAIC_FRAGMENT,
    MOSAIC_TURN,
    MOSAIC_VERTEX,
    STAR_FRAGMENT,
    STAR_VERTEX,
    VIGNETTE_FRAGMENT,
    WISP_FRAGMENT,
    WISP_VERTEX,
} from "./shaders";
import { skyNow, skyRemakes, skyTuning, starLookOf } from "../sky";
import type { SkyStars } from "../sky";
import { bandAxes, makeHaze, makeStars, starUniforms } from "./stars";
import type { StarField, StarLook } from "./stars";

/**
 * The share of one display frame that sending a planet's pictures to the graphics card may take while the scene is
 * being watched. The frame has its drawing to do as well: at 240 Hz a frame is 4.2 ms, and one that spent 3 ms or
 * more sending was a refresh or two late, for every frame of the third of a second a planet took to send.
 */
const UPLOAD_SHARE = 0.3;
/** Milliseconds a frame may spend sending before any planet is on show: nothing is watched yet, so only speed counts. */
const UPLOAD_UNSEEN = 8;
/** Full planets held at once: the one the camera is at and the one it flies to. Each takes a lot of GPU memory. */
const PLANETS_KEPT = 2;

interface PlanetSlot {
    body: Body;
    /** The body's group: stand-in, site rings, and the full planet while it has one. */
    holder: THREE.Object3D;
    full: FullPlanet | null;
    attaching: boolean;
    /** When it was last wanted (performance.now()). */
    wantedAt: number;
}
type PlanetFiles = { data: PlanetData; maps: PlanetMaps };

export interface StageSources {
    /** Base URL of the pack's planets folder, ending in a separator. */
    planetsBase: string;
    /** The smoke texture the wisps and the bend read from, if the pack has one. */
    smokeTexture?: string;
}

const RAD = Math.PI / 180;
// The shots are composed for the design's frame, the shape of the campaign screens' own stage (1920 by 1080). The
// frame is fitted inside the window and centred, as that stage is, so what a shot frames keeps its place under the
// screens whatever the window's shape. A window of another shape sees more of the scene round the frame, not less.
const FRAME_ASPECT = 16 / 9;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Side of the cube of dust that travels with the camera, wrapping round it, so there is always something to pass. */
const DUST_SIDE = 90;
const DUST_COUNT = 1600;
/** The mosaic rides with the camera at this distance, further than anything near. */
const MOSAIC_DISTANCE = 6000;
/** The most mosaic cells that sit round a star, brightest first; cells beyond that number are scattered evenly. */
const MOSAIC_STARS = 2500;
/** The band's glow and then the stars are drawn before everything else that is see-through, so that all of it lies over them. */
const HAZE_ORDER = -4;
const STAR_ORDER = -3;
/** Range of mosaic cell counts. */
const MOSAIC_FEWEST = 50;
const MOSAIC_MOST = 40000;
/** Seconds the mosaic's sweep runs at full strength before handing over to the faster-than-light fade. */
const MOSAIC_LEAD = 0.5;
/** Faster-than-light lines fill a cylinder round the line of travel: most of them, its radius and its length. */
const STREAK_MOST = 4000;
const STREAK_REACH = 220;
const STREAK_DEPTH = 500;

export class Stage {
    readonly canvas: HTMLCanvasElement;
    private renderer: THREE.WebGLRenderer;
    private scene = new THREE.Scene();
    // The far plane has to reach across the whole world.
    private camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 2_000_000);
    private sun = new THREE.DirectionalLight(0xffffff, 2.8);
    private ambient = new THREE.AmbientLight(0x4a5a80, 0.45);
    private sunDirection = new THREE.Vector3(1, 0.6, 0.8).normalize();
    private worldGroup = new THREE.Group();
    /** The sky's numbers on show (see ../sky): the pack's, or the sky panel's in their place. Looked at every frame. */
    private skyShown: SkyStars = skyNow();
    /** The sky's stars as numbers: what is drawn, and what the mosaic picks its brightest from. */
    private starField: StarField = makeStars(starLookOf(this.skyShown));
    private stars: THREE.Mesh;
    private starUniforms = {
        uViewport: { value: new THREE.Vector2(1920, 1080) },
        uScale: { value: 1 },
        uTime: { value: 0 },
        uMiddle: { value: new THREE.Vector2() },
        uSpill: { value: new THREE.Vector4() },
        uSpillReach: { value: 0 },
        uTwinkle: { value: new THREE.Vector4() },
        uLean: { value: 0 },
    };
    /** The band's glow: made the first time it is asked for, since it is usually left out. */
    private haze: THREE.Mesh | null = null;
    private hazeMap: THREE.DataTexture | null = null;
    private hazeUniforms = {
        uMap: { value: null as THREE.Texture | null },
        uPole: { value: new THREE.Vector3() },
        uCentre: { value: new THREE.Vector3() },
        uSide: { value: new THREE.Vector3() },
        uWarm: { value: new THREE.Vector3() },
        uCool: { value: new THREE.Vector3() },
        uStrength: { value: 0 },
    };
    /** What the glow's picture was last made from, to know when to make it again. */
    private hazeMadeFrom = "";
    private dust: THREE.Points;
    private dustHome: Float32Array;
    private streaks: THREE.LineSegments;
    private streakSeeds: Float32Array;
    private wisps: THREE.Mesh;
    // Colours here are only placeholders: every frame takes them from the style.
    private wispUniforms = {
        uTravel: { value: new THREE.Vector3(0, 0, 1) },
        uSide: { value: new THREE.Vector3(1, 0, 0) },
        uUp: { value: new THREE.Vector3(0, 1, 0) },
        uTime: { value: 0 },
        uSmokeLevel: { value: 0 },
        uSparkLevel: { value: 0 },
        uSmoke: { value: new THREE.Color(0xffffff) },
        uSpark: { value: new THREE.Color(0xffffff) },
        uSmokeTex: { value: null as THREE.Texture | null },
        uHasTex: { value: 0 },
        uEdge: { value: 0.35 },
        uThick: { value: 1 },
        uLodBias: { value: 0 },
    };
    private mosaic = new THREE.Group();
    private mosaicGlow: THREE.Mesh;
    private mosaicOutlines: THREE.LineSegments;
    private mosaicChains: THREE.Mesh;
    private mosaicUniforms = {
        uAhead: { value: new THREE.Vector3(0, 0, 1) },
        uAge: { value: 0 },
        uSpeed: { value: 0.5 },
        uChance: { value: 0 },
        uLevel: { value: 0 },
        uColor: { value: new THREE.Color(0xbfd4ff) },
    };
    private mosaicFillGain = { value: 0.6 };
    private mosaicFillSoft = { value: 0 };
    private mosaicOutlineGain = { value: 0 };
    private mosaicChainChance = { value: 0 };
    private mosaicCells = 0;
    private mosaicChainCount = 1;
    /** The move's clock when faster-than-light began to come on; null while it is off. */
    private ftlBegan: number | null = null;
    private bent: THREE.WebGLRenderTarget | null = null;
    /** Decodes planet images off the main thread. Its worker is stopped with the stage. */
    private decoder = makeDecoder();
    /** Stands for whichever strip of a picture is being sent to the graphics card. */
    private stripSource = new THREE.Texture();
    private stripAt = new THREE.Vector2();
    /** Whether the programs of the faster-than-light effects have been asked for ahead of their first use. */
    private warmed = false;
    /** Whether a frame has yet asked for the planets it needs: see `settled`. */
    private asked = false;
    private bendUniforms = {
        tScene: { value: null as THREE.Texture | null },
        uSmokeTex: { value: null as THREE.Texture | null },
        uHasTex: { value: 0 },
        uStretch: { value: 0 },
        uSmear: { value: 0 },
        uSplit: { value: 0 },
        uShimmer: { value: 0 },
        uRipple: { value: 0 },
        uTint: { value: 0 },
        uFlash: { value: 0 },
        uTintMain: { value: new THREE.Color(0xffffff) },
        uTintBright: { value: new THREE.Color(0xffffff) },
        uTime: { value: 0 },
        uAspect: { value: 16 / 9 },
        uCentre: { value: new THREE.Vector2(0.5, 0.5) },
    };
    private bendScene = new THREE.Scene();
    private vignetteScene = new THREE.Scene();
    private vignetteUniforms = { uEdges: { value: 0 }, uCentre: { value: 0 } };
    private flatCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private smoke: THREE.Texture | null = null;
    private travel = new THREE.Quaternion();
    private travelBasis = new THREE.Matrix4();
    private travelAxes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    private projected = new THREE.Vector3();
    /** Bodies that can turn about their axis, by id. */
    private turnable = new Map<string, THREE.Object3D>();
    /** The mark on the ground at each site: see siteMark.ts. Only the site on show has its mark drawn. */
    readonly marks = new SiteMarks();
    /** Bodies with planet data; most are stand-ins at any moment. */
    private planetSlots = new Map<string, PlanetSlot>();
    private planetPlaces: { id: string; at: Vec3 }[] = [];
    /** Loaded or loading planet files by id; they outlive a rebuild of the world. */
    private planetFiles = new Map<string, Promise<PlanetFiles | null>>();
    private planetFailed = new Set<string>();
    /** Seconds the planets have been alive: their clouds and pulses run on it, moving or not. */
    private planetClock = 0;
    private lastDrawn = 0;
    /** Milliseconds a frame of this display takes, as near as the frames drawn tell: the shortest gap lately. */
    private frameTime = 1000 / 60;
    /** Whether a full planet has been put on show yet. Until one has, the canvas is covered and nobody is watching. */
    private shownFull = false;
    /** Bumped on every rebuild, so a planet that loads for an older world is not added to a newer one. */
    private worldVersion = 0;
    private disposed = false;

    constructor(
        canvas: HTMLCanvasElement,
        private sources: StageSources
    ) {
        this.canvas = canvas;
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.scene.background = new THREE.Color(0x05060a);
        this.sun.position.copy(this.sunDirection);
        this.scene.add(this.sun, this.ambient, this.worldGroup);

        this.stars = this.makeStars();
        this.tellSky(starLookOf(this.skyShown));
        const { points, home } = this.makeDust();
        this.dust = points;
        this.dustHome = home;
        const streaks = this.makeStreaks();
        this.streaks = streaks.lines;
        this.streakSeeds = streaks.seeds;
        this.wisps = this.makeWisps();
        const mosaicMaterial = (soft: { value: number }, gain: { value: number }) =>
            new THREE.ShaderMaterial({
                uniforms: { ...this.mosaicUniforms, uSoft: soft, uGain: gain },
                vertexShader: MOSAIC_VERTEX,
                fragmentShader: MOSAIC_FRAGMENT,
                side: THREE.DoubleSide,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
            });
        this.mosaicGlow = new THREE.Mesh(new THREE.BufferGeometry(), mosaicMaterial(this.mosaicFillSoft, this.mosaicFillGain));
        this.mosaicOutlines = new THREE.LineSegments(new THREE.BufferGeometry(), mosaicMaterial({ value: 0 }, this.mosaicOutlineGain));
        const chainUniforms = { uAge: this.mosaicUniforms.uAge, uLevel: this.mosaicUniforms.uLevel, uColor: this.mosaicUniforms.uColor, uChance: this.mosaicChainChance };
        this.mosaicChains = new THREE.Mesh(
            new THREE.BufferGeometry(),
            new THREE.ShaderMaterial({
                uniforms: chainUniforms,
                vertexShader: CHAIN_VERTEX,
                fragmentShader: CHAIN_FRAGMENT,
                side: THREE.DoubleSide,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
            })
        );
        this.mosaicGlow.frustumCulled = this.mosaicOutlines.frustumCulled = this.mosaicChains.frustumCulled = false;
        this.mosaic.add(this.mosaicGlow, this.mosaicOutlines, this.mosaicChains);
        this.mosaic.visible = false;
        this.scene.add(this.stars, this.dust, this.mosaic, this.wisps, this.streaks);

        const sheet = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, transparent: boolean) => {
            const mesh = new THREE.Mesh(
                new THREE.PlaneGeometry(2, 2),
                new THREE.ShaderMaterial({ uniforms, vertexShader: BEND_VERTEX, fragmentShader, depthTest: false, depthWrite: false, transparent })
            );
            mesh.frustumCulled = false;
            return mesh;
        };
        this.bendScene.add(sheet(BEND_FRAGMENT, this.bendUniforms, false));
        this.vignetteScene.add(sheet(VIGNETTE_FRAGMENT, this.vignetteUniforms, true));
        this.loadSmoke();
    }

    private loadSmoke(): void {
        const url = this.sources.smokeTexture;
        if (!url) return;
        // Wisps and ripples are drawn plain until (or unless) the texture arrives.
        new THREE.TextureLoader().load(
            url,
            (smoke) => {
                if (this.disposed) return smoke.dispose();
                smoke.wrapS = smoke.wrapT = THREE.RepeatWrapping;
                smoke.needsUpdate = true;
                // Onto the graphics card now. Left to its first use, it was sent in the middle of the first trip, in
                // the frame faster-than-light came on.
                this.renderer.initTexture(smoke);
                this.smoke = smoke;
                this.wispUniforms.uSmokeTex.value = smoke;
                this.wispUniforms.uHasTex.value = 1;
                this.bendUniforms.uSmokeTex.value = smoke;
                this.bendUniforms.uHasTex.value = 1;
            },
            undefined,
            () => console.warn("The smoke texture could not be loaded; the wisps are drawn plain.")
        );
    }

    private makeWisps(): THREE.Mesh {
        const material = new THREE.ShaderMaterial({
            uniforms: this.wispUniforms,
            vertexShader: WISP_VERTEX,
            fragmentShader: WISP_FRAGMENT,
            side: THREE.BackSide,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), material);
        mesh.frustumCulled = false;
        mesh.visible = false;
        // Over everything else.
        mesh.renderOrder = 10;
        return mesh;
    }

    private makeStreaks(): { lines: THREE.LineSegments; seeds: Float32Array } {
        const random = seeded(23);
        // Per streak: angle round the line of travel, distance from it, place along it, relative length.
        const seeds = new Float32Array(STREAK_MOST * 4);
        for (let i = 0; i < STREAK_MOST; i++) seeds.set([random() * Math.PI * 2, 4 + Math.sqrt(random()) * STREAK_REACH, random(), 0.4 + random() * 0.6], i * 4);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(STREAK_MOST * 6), 3));
        const material = new THREE.LineBasicMaterial({ color: 0xbfd4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
        const lines = new THREE.LineSegments(geometry, material);
        lines.frustumCulled = false;
        lines.visible = false;
        return { lines, seeds };
    }

    /** The stars' numbers as one batch for the graphics card: a small square patch a star. */
    private starGeometry(): THREE.InstancedBufferGeometry {
        const field = this.starField;
        const geometry = new THREE.InstancedBufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
        geometry.setIndex([0, 1, 2, 0, 2, 3]);
        geometry.setAttribute("aDir", new THREE.InstancedBufferAttribute(field.directions, 3));
        geometry.setAttribute("aColor", new THREE.InstancedBufferAttribute(field.colors, 3));
        geometry.setAttribute("aStar", new THREE.InstancedBufferAttribute(field.lights, 2));
        geometry.instanceCount = field.count;
        skyTuning.drawn = field.count;
        return geometry;
    }

    /**
     * The stars, drawn in a single call. Nothing about them is worked out again while the scene plays: the graphics
     * card turns them with the view. They are made again only when the sky's numbers change (see showSky).
     */
    private makeStars(): THREE.Mesh {
        const material = new THREE.ShaderMaterial({
            uniforms: this.starUniforms,
            vertexShader: STAR_VERTEX,
            fragmentShader: STAR_FRAGMENT,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        const stars = new THREE.Mesh(this.starGeometry(), material);
        stars.frustumCulled = false;
        stars.renderOrder = STAR_ORDER;
        return stars;
    }

    /** Tell the star program and the band's glow what the look is now. Cheap: done whenever the sky's numbers change. */
    private tellSky(look: StarLook): void {
        const told = starUniforms(look);
        this.starUniforms.uMiddle.value.set(...told.middle);
        this.starUniforms.uSpill.value.set(...told.spill);
        this.starUniforms.uSpillReach.value = told.reach;
        this.starUniforms.uTwinkle.value.set(...told.twinkle);
        this.starUniforms.uLean.value = told.lean;

        const glow = look.haze;
        this.hazeUniforms.uStrength.value = glow.strength;
        if (this.haze) this.haze.visible = glow.strength > 0;
        if (!(glow.strength > 0)) return;
        // The glow's picture follows the band and the seed, and is made again only when one of them changes.
        const from = JSON.stringify([look.seed, look.band, glow.spread, glow.lane]);
        if (from !== this.hazeMadeFrom) {
            this.hazeMadeFrom = from;
            const picture = makeHaze(look);
            this.hazeMap?.dispose();
            const map = new THREE.DataTexture(picture.data, picture.width, picture.height, THREE.RGBAFormat, THREE.UnsignedByteType);
            map.wrapS = THREE.RepeatWrapping;
            map.wrapT = THREE.ClampToEdgeWrapping;
            map.magFilter = map.minFilter = THREE.LinearFilter;
            map.needsUpdate = true;
            this.hazeMap = map;
            const axes = bandAxes(look.band);
            this.hazeUniforms.uMap.value = map;
            this.hazeUniforms.uPole.value.set(...axes.pole);
            this.hazeUniforms.uCentre.value.set(...axes.centre);
            this.hazeUniforms.uSide.value.set(...axes.side);
        }
        this.hazeUniforms.uWarm.value.set(...glow.warm);
        this.hazeUniforms.uCool.value.set(...glow.cool);
        if (!this.haze) {
            // One sheet over the whole view, behind everything, reading the one small picture.
            const material = new THREE.ShaderMaterial({
                uniforms: this.hazeUniforms,
                vertexShader: HAZE_VERTEX,
                fragmentShader: HAZE_FRAGMENT,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
            });
            this.haze = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
            this.haze.frustumCulled = false;
            this.haze.renderOrder = HAZE_ORDER;
            this.scene.add(this.haze);
        }
    }

    /**
     * Take up the sky's numbers when they have changed. A change that only the star program needs to hear of is
     * told at once; one that moves, adds or recolours stars makes them all again, which takes a twentieth of a
     * second or so, and the mosaic of faster-than-light with them the next time it is wanted.
     */
    private showSky(sky: SkyStars): void {
        const look = starLookOf(sky);
        if (skyRemakes(this.skyShown, sky)) {
            this.starField = makeStars(look);
            this.stars.geometry.dispose();
            this.stars.geometry = this.starGeometry();
            this.mosaicCells = 0;
        }
        this.skyShown = sky;
        this.tellSky(look);
    }

    private makeDust(): { points: THREE.Points; home: Float32Array } {
        const random = seeded(11);
        const home = new Float32Array(DUST_COUNT * 3);
        for (let i = 0; i < home.length; i++) home[i] = (random() - 0.5) * DUST_SIDE;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(DUST_COUNT * 3), 3));
        const material = new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, color: 0x66779a, transparent: true, opacity: 0.6, depthWrite: false });
        const points = new THREE.Points(geometry, material);
        points.frustumCulled = false;
        return { points, home };
    }

    /**
     * Build the mosaic for a number of cells: one round each of the brightest stars, then round scattered points.
     * Only so many cells take a star, since the fainter stars crowd into a band and the cells should not.
     * A cell's glow is a fan of triangles from its point to its walls, its outline a line per wall. Chains are walks
     * from corner to corner along the walls, each keeping roughly to a direction of its own.
     */
    private buildMosaic(count: number): void {
        // The stars are listed brightest first.
        const directions = this.starField.directions;
        const points = Array.from({ length: Math.min(count, MOSAIC_STARS, this.starField.count) }, (_, i): Vec3 => [directions[i * 3], directions[i * 3 + 1], directions[i * 3 + 2]]);
        const scatter = seeded(53);
        const anywhere = (random: () => number): Vec3 => {
            const z = random() * 2 - 1;
            const angle = random() * Math.PI * 2;
            const r = Math.sqrt(1 - z * z);
            return [r * Math.cos(angle), z, r * Math.sin(angle)];
        };
        while (points.length < count) points.push(anywhere(scatter));
        const cells = cellsRound(points);
        const corners = cells.reduce((sum, cell) => sum + cell.corners.length, 0);
        const random = seeded(31);
        const distance = MOSAIC_DISTANCE;
        const room = (vertices: number) => ({
            position: new Float32Array(vertices * 3),
            star: new Float32Array(vertices * 3),
            cell: new Float32Array(vertices * 4),
            rim: new Float32Array(vertices),
            used: 0,
        });
        const glow = room(corners * 3);
        const outline = room(corners * 2);
        cells.forEach((cell, i) => {
            const point = points[i];
            const [late, long, bright, number] = [0.12 * random(), 0.8 + 0.4 * random(), 0.2 + 0.8 * random(), random()];
            const put = (into: typeof glow, at: Vec3, rim: number) => {
                const v = into.used++;
                into.position.set([at[0] * distance, at[1] * distance, at[2] * distance], v * 3);
                into.star.set(point, v * 3);
                into.cell.set([late, long, bright, number], v * 4);
                into.rim[v] = rim;
            };
            cell.corners.forEach((corner, k) => {
                const next = cell.corners[(k + 1) % cell.corners.length];
                put(glow, point, 0);
                put(glow, corner, 1);
                put(glow, next, 1);
                put(outline, corner, 1);
                put(outline, next, 1);
            });
        });
        for (const [object, parts] of [
            [this.mosaicGlow, glow],
            [this.mosaicOutlines, outline],
        ] as const) {
            object.geometry.dispose();
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute("position", new THREE.BufferAttribute(parts.position, 3));
            geometry.setAttribute("aStar", new THREE.BufferAttribute(parts.star, 3));
            geometry.setAttribute("aCell", new THREE.BufferAttribute(parts.cell, 4));
            geometry.setAttribute("aRim", new THREE.BufferAttribute(parts.rim, 1));
            object.geometry = geometry;
        }

        const chainCount = Math.min(1500, Math.max(100, Math.round(count / 8)));
        const walk = seeded(71);
        const most = chainCount * CHAIN_WALLS_MOST * 6;
        const ribbon = { position: new Float32Array(most * 3), chain: new Float32Array(most * 3), side: new Float32Array(most), used: 0 };
        for (let c = 0; c < chainCount; c++) {
            const [number, bright, way] = [walk(), 0.6 + 0.4 * walk(), anywhere(walk)];
            const walls = CHAIN_WALLS_FEWEST + Math.floor(walk() * (CHAIN_WALLS_MOST - CHAIN_WALLS_FEWEST + 1));
            let cell = Math.floor(walk() * cells.length);
            let corner = Math.floor(walk() * cells[cell].corners.length);
            const been: Vec3[] = [];
            for (let step = 0; step < walls; step++) {
                const here = cells[cell].corners[corner];
                // Three walls meet at a corner: this cell's two either side of it, and a third reached through the
                // neighbour across the next wall.
                const size = cells[cell].corners.length;
                const ways: [number, number][] = [
                    [cell, (corner + 1) % size],
                    [cell, (corner + size - 1) % size],
                ];
                const over = cells[cell].across[corner];
                const back = over < 0 ? -1 : cells[over].across.indexOf(cell);
                if (back >= 0) ways.push([over, (back + 2) % cells[over].corners.length]);
                // Never back to a visited corner; mostly the way that goes furthest in the chain's own direction.
                const onward = ways
                    .map(([toCell, toCorner]) => ({ toCell, toCorner, there: cells[toCell].corners[toCorner] }))
                    .filter(({ there }) => !been.some((was) => there[0] * was[0] + there[1] * was[1] + there[2] * was[2] > 1 - 1e-9))
                    .map((to) => ({ ...to, gain: (to.there[0] - here[0]) * way[0] + (to.there[1] - here[1]) * way[1] + (to.there[2] - here[2]) * way[2] }))
                    .sort((a, b) => b.gain - a.gain);
                if (onward.length === 0) break;
                const next = onward[onward.length > 1 && walk() < 0.25 ? 1 : 0];
                const there = next.there;
                const across: Vec3 = [here[1] * there[2] - here[2] * there[1], here[2] * there[0] - here[0] * there[2], here[0] * there[1] - here[1] * there[0]];
                const length = Math.hypot(...across);
                if (length > 1e-9) {
                    const put = (at: Vec3, along: number, side: number) => {
                        const v = ribbon.used++;
                        for (let axis = 0; axis < 3; axis++) ribbon.position[v * 3 + axis] = (at[axis] + (side * CHAIN_HALF_WIDTH * across[axis]) / length) * distance;
                        ribbon.chain.set([number, along, bright], v * 3);
                        ribbon.side[v] = side;
                    };
                    put(here, step, -1);
                    put(here, step, 1);
                    put(there, step + 1, 1);
                    put(here, step, -1);
                    put(there, step + 1, 1);
                    put(there, step + 1, -1);
                }
                been.push(here);
                [cell, corner] = [next.toCell, next.toCorner];
            }
        }
        this.mosaicChains.geometry.dispose();
        const chains = new THREE.BufferGeometry();
        chains.setAttribute("position", new THREE.BufferAttribute(ribbon.position, 3));
        chains.setAttribute("aChain", new THREE.BufferAttribute(ribbon.chain, 3));
        chains.setAttribute("aSide", new THREE.BufferAttribute(ribbon.side, 1));
        chains.setDrawRange(0, ribbon.used);
        this.mosaicChains.geometry = chains;
        this.mosaicChainCount = chainCount;
        this.mosaicCells = count;
    }

    /** The mosaic in faster-than-light: timed from when it begins to come on, sweeping out from the point ahead. */
    private drawMosaic(state: CameraState, look: Style["mosaic"], glitch: number): void {
        const count = Math.min(MOSAIC_MOST, Math.max(MOSAIC_FEWEST, Math.round(look.cells)));
        // Built as soon as the count is known, since building takes a moment.
        if (look.opacity > 0 && count !== this.mosaicCells) this.buildMosaic(count);
        if (state.ftl <= 0.001) this.ftlBegan = null;
        else if (this.ftlBegan === null || state.t < this.ftlBegan) this.ftlBegan = state.t;
        if (this.ftlBegan === null) {
            this.mosaic.visible = false;
            return;
        }
        const age = state.t - this.ftlBegan;
        const level = clamp01(look.opacity) * clamp01(Math.max(this.glitched(state.ftl, state.t, glitch) * 2.5, 1 - age / MOSAIC_LEAD));
        this.mosaic.visible = level > 0.001 && count === this.mosaicCells;
        if (!this.mosaic.visible) return;
        const uniforms = this.mosaicUniforms;
        uniforms.uAhead.value.set(...state.heading).normalize();
        if (uniforms.uAhead.value.dot(this.camera.getWorldDirection(this.projected)) < 0) uniforms.uAhead.value.negate();
        uniforms.uAge.value = age;
        // A rate per second in view (about a twelfth of the sky) as a chance per cell or chain per turn.
        uniforms.uChance.value = Math.min(1, (Math.max(0, look.moments || 0) * 12 * MOSAIC_TURN) / count);
        this.mosaicChainChance.value = Math.min(1, (Math.max(0, look.chains || 0) * 12 * CHAIN_TURN) / this.mosaicChainCount);
        uniforms.uSpeed.value = Math.max(1, look.speed) * RAD;
        uniforms.uLevel.value = level;
        this.mosaicFillGain.value = clamp01(look.fill);
        this.mosaicFillSoft.value = 1 - clamp01(look.even);
        this.mosaicOutlineGain.value = clamp01(look.outline);
        this.mosaicGlow.visible = look.fill > 0;
        this.mosaicOutlines.visible = look.outline > 0;
        this.mosaicChains.visible = look.chains > 0;
        this.mosaic.position.copy(this.camera.position);
    }

    /** Mark one site on the ground, by "body/site", or none: the place of the mission on show. */
    setSiteOnShow(site: string | null): void {
        this.marks.show(site);
    }

    /** Turn each body about its axis by the given radians. Its sites turn with it. */
    setTurns(turns: Record<string, number>): void {
        for (const [id, object] of this.turnable) object.rotation.y = turns[id] ?? 0;
    }

    /** Rebuild everything that depends on the world, and find out which bodies have planet data. */
    setWorld(world: World, planetIds: readonly string[]): void {
        for (const child of [...this.worldGroup.children]) {
            this.worldGroup.remove(child);
            child.traverse((node) => {
                const mesh = node as THREE.Mesh;
                mesh.geometry?.dispose();
                const material = mesh.material;
                if (Array.isArray(material)) material.forEach((m) => m.dispose());
                else material?.dispose();
            });
        }
        this.turnable.clear();
        this.marks.clear();
        for (const slot of this.planetSlots.values()) if (slot.full) this.releasePlanet(slot);
        const groupColor = new Map(world.groups.map((group) => [group.id, group.color]));
        const markerPositions: number[] = [];
        const markerColors: number[] = [];
        for (const body of world.bodies) {
            // The world's data may still list nebulae: nothing is drawn for one, not even a dot.
            if (body.kind === "nebula") continue;
            const position = worldPosition(world, body);
            const color = new THREE.Color(groupColor.get(body.group) ?? "#aaaaaa");
            const object = body.kind === "black-hole" ? this.makeBlackHole(body.radius) : this.makePlanet(body, color);
            object.position.set(...position);
            this.worldGroup.add(object);
            this.turnable.set(body.id, object);
            markerPositions.push(...position);
            markerColors.push(color.r, color.g, color.b);
        }
        // A dot per body, so distant bodies never vanish below a pixel.
        const markers = new THREE.BufferGeometry();
        markers.setAttribute("position", new THREE.Float32BufferAttribute(markerPositions, 3));
        markers.setAttribute("color", new THREE.Float32BufferAttribute(markerColors, 3));
        const dots = new THREE.Points(markers, new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true }));
        dots.frustumCulled = false;
        this.worldGroup.add(dots);

        this.worldVersion++;
        this.planetSlots = new Map();
        this.planetPlaces = [];
        this.planetFailed.clear();
        for (const body of world.bodies) {
            const holder = this.turnable.get(body.id);
            if (!holder || !planetIds.includes(body.id) || body.kind === "nebula" || body.kind === "black-hole") continue;
            this.planetSlots.set(body.id, { body, holder, full: null, attaching: false, wantedAt: 0 });
            this.planetPlaces.push({ id: body.id, at: worldPosition(world, body) });
        }
        for (const id of [...this.planetFiles.keys()]) if (!this.planetSlots.has(id)) this.dropPlanetFiles(id);
    }

    /** Each frame: make the planets the camera needs full, and let go of an unneeded one beyond the number kept. */
    private choosePlanets(state: CameraState, bound: string | null): void {
        if (this.planetSlots.size === 0) return;
        const wanted = wantedPlanets({ pos: state.pos, heading: state.heading, speed: state.speed }, this.planetPlaces);
        // Where a move is going is wanted from its first frame, not when it comes into view part of the way there:
        // its files are read while the camera is still turning away from where it was.
        if (bound && !wanted.includes(bound)) wanted.push(bound);
        const now = performance.now();
        for (const id of wanted) {
            const slot = this.planetSlots.get(id);
            if (!slot || this.planetFailed.has(id)) continue;
            slot.wantedAt = now;
            if (!slot.full && !slot.attaching) void this.attachPlanet(slot, this.worldVersion);
        }
        this.asked = true;
        if (this.planetFiles.size <= PLANETS_KEPT) return;
        let oldest: PlanetSlot | null = null;
        for (const [id, slot] of this.planetSlots) {
            if (!this.planetFiles.has(id) || wanted.includes(id) || slot.attaching) continue;
            if (!oldest || slot.wantedAt < oldest.wantedAt) oldest = slot;
        }
        if (oldest) this.releasePlanet(oldest);
    }

    /**
     * Whether what the camera first looked at is in: the planets its frames ask for have been asked for, and none
     * is still being read. A planet that could not be read counts as in, with its plain ball.
     */
    get settled(): boolean {
        return this.asked && !this.loading;
    }

    /** Whether any wanted planet is still loading: the scene draws at full rate until it is in. */
    get loading(): boolean {
        for (const slot of this.planetSlots.values()) if (slot.attaching) return true;
        return false;
    }

    private async attachPlanet(slot: PlanetSlot, version: number): Promise<void> {
        const id = slot.body.id;
        slot.attaching = true;
        // While its files are read, nothing is drawn in its place: the plain ball stands in only for a planet with
        // no art, or one whose art could not be read. Seen from where the camera rests, a ball that turns into a
        // planet a second or two later reads as the planet arriving broken.
        slot.holder.visible = false;
        let files = this.planetFiles.get(id);
        if (!files) {
            // The landing shot looks across the ground towards the horizon, where this is what keeps the map sharp.
            const anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
            const cap = textureCap(this.renderer.capabilities.maxTextureSize);
            files = loadPlanet(this.sources.planetsBase, id, cap, anisotropy, this.decoder)
                .then(async (loaded) => {
                    // Onto the graphics card a little each frame, before the planet is built and drawn.
                    await uploadMaps(
                        loaded.maps,
                        {
                            whole: (texture) => {
                                if (!this.disposed) this.renderer.initTexture(texture);
                            },
                            room: (texture) => {
                                if (!this.disposed) this.renderer.initTexture(texture);
                            },
                            strip: (texture, bitmap, y, last) => {
                                if (this.disposed) return;
                                // Mipmaps are made once, from the whole picture, when its last strip is in.
                                texture.mipmapsAutoUpdate = last;
                                this.stripSource.image = bitmap;
                                this.renderer.copyTextureToTexture(this.stripSource, texture, null, this.stripAt.set(0, y));
                                this.stripSource.image = null;
                            },
                        },
                        () => this.nextFrame(),
                        () => this.uploadAllowance()
                    );
                    return loaded;
                })
                .catch((error) => {
                    console.warn(`The planet for ${id} could not be loaded; its stand-in stays.`, error);
                    return null;
                });
            this.planetFiles.set(id, files);
        }
        const loaded = await files;
        // Built in a frame of its own, not on top of the one its last pictures were sent in.
        if (loaded && !this.disposed) await this.nextFrame();
        // The world was rebuilt, or the planet let go of, while it loaded.
        const stale = () => this.disposed || version !== this.worldVersion || this.planetFiles.get(id) !== files || !!slot.full;
        if (!loaded || stale()) {
            slot.attaching = false;
            slot.holder.visible = true;
            if (!loaded && !this.disposed) {
                if (this.planetFiles.get(id) === files) this.planetFiles.delete(id);
                this.planetFailed.add(id);
            }
            return;
        }
        const full = buildPlanet(slot.body, loaded.data, loaded.maps, {
            direction: this.sunDirection,
            sun: this.sun.color.clone().multiplyScalar(this.sun.intensity),
            ambient: this.ambient.color.clone().multiplyScalar(this.ambient.intensity),
        });
        // Its shader programs are built before it is shown, so its first frame does not wait on them.
        await this.programsReady(full.object, this.camera, this.scene);
        slot.attaching = false;
        slot.holder.visible = true;
        if (stale()) {
            this.scrap(full);
            return;
        }
        slot.full = full;
        this.shownFull = true;
        for (const child of slot.holder.children) if (child.name === "stand-in") child.visible = false;
        // Site marks lie over the ground, which is uneven on a full planet.
        this.marks.ground(slot.body.id, full);
        slot.holder.add(full.object);
    }

    /** The next display frame. A hidden window gets none, and what waits on this waits with it. */
    private nextFrame(): Promise<unknown> {
        return new Promise((resolve) => requestAnimationFrame(resolve));
    }

    /** Milliseconds this frame may spend sending pictures to the graphics card: see UPLOAD_SHARE and UPLOAD_UNSEEN. */
    private uploadAllowance(): number {
        return this.shownFull ? Math.min(UPLOAD_BUDGET, this.frameTime * UPLOAD_SHARE) : UPLOAD_UNSEEN;
    }

    /** Free what a built planet holds on the graphics card, other than its maps. */
    private scrap(full: FullPlanet): void {
        full.object.traverse((node) => {
            const mesh = node as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
            mesh.geometry?.dispose();
            mesh.material?.dispose();
        });
    }

    private releasePlanet(slot: PlanetSlot): void {
        if (slot.full) {
            slot.holder.remove(slot.full.object);
            this.scrap(slot.full);
            slot.full = null;
            for (const child of slot.holder.children) if (child.name === "stand-in") child.visible = true;
            this.marks.ground(slot.body.id, null);
        }
        this.dropPlanetFiles(slot.body.id);
    }

    private dropPlanetFiles(id: string): void {
        const files = this.planetFiles.get(id);
        this.planetFiles.delete(id);
        void files?.then((loaded) => loaded && disposeMaps(loaded.maps));
    }

    /** A faceted ball with seeded light and dark patches, standing in for a planet with no data or not yet loaded. */
    private makePlanet(body: Body, color: THREE.Color): THREE.Group {
        const geometry = new THREE.IcosahedronGeometry(body.radius, 12);
        const position = geometry.getAttribute("position");
        const random = seeded(seedFrom(body.id));
        const waves = [0, 1, 2].map(() => ({ x: random() * 2 - 1, y: random() * 2 - 1, z: random() * 2 - 1, phase: random() * 6.28 }));
        const colors = new Float32Array(position.count * 3);
        const tint = new THREE.Color();
        // Not indexed: each three vertices are one face with one flat colour.
        for (let face = 0; face < position.count; face += 3) {
            const cx = (position.getX(face) + position.getX(face + 1) + position.getX(face + 2)) / (3 * body.radius);
            const cy = (position.getY(face) + position.getY(face + 1) + position.getY(face + 2)) / (3 * body.radius);
            const cz = (position.getZ(face) + position.getZ(face + 1) + position.getZ(face + 2)) / (3 * body.radius);
            let patch = 0;
            waves.forEach((wave, i) => (patch += Math.sin((cx * wave.x + cy * wave.y + cz * wave.z) * (2.5 + i * 2.5) + wave.phase) / (i + 1)));
            const shade = 0.62 + 0.2 * Math.sign(patch) * Math.min(1, Math.abs(patch)) + (random() - 0.5) * 0.12;
            tint.copy(color).multiplyScalar(shade);
            for (let v = 0; v < 3; v++) colors.set([tint.r, tint.g, tint.b], (face + v) * 3);
        }
        geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        const planet = new THREE.Group();
        const standIn = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 }));
        standIn.name = "stand-in";
        planet.add(standIn);
        // A mark on the ground at each site (see siteMark.ts). It is drawn for the site on show only, so a planet
        // does not wear the marks of every mission played on it.
        for (const site of body.sites ?? []) {
            planet.add(this.marks.add(body, site));
        }
        return planet;
    }

    private makeBlackHole(radius: number): THREE.Group {
        const group = new THREE.Group();
        const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.8, radius * 0.12, 8, 48), new THREE.MeshBasicMaterial({ color: 0xffc070 }));
        ring.rotation.x = Math.PI / 2.4;
        group.add(new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 16), new THREE.MeshBasicMaterial({ color: 0x000000 })), ring);
        return group;
    }

    /** Draw the scene off screen, then to the view bent about the point of travel. */
    /** The off-screen picture the scene is drawn into during faster-than-light, at the canvas's size. */
    private offscreen(): THREE.WebGLRenderTarget {
        const [w, h] = [this.canvas.width, this.canvas.height];
        if (!this.bent || this.bent.width !== w || this.bent.height !== h) {
            this.bent?.dispose();
            this.bent = new THREE.WebGLRenderTarget(w, h, { samples: 4 });
        }
        return this.bent;
    }

    /**
     * Ask for the shader programs of everything under `root` to be built now, and wait until they are. With
     * `among`, the scene whose lights it is drawn under, they are built for the screen and for the off-screen
     * picture, which takes programs of its own. Built this way the frames go on meanwhile; left to the first draw,
     * each program stops them for as long as it takes, a quarter of a second or more the first time it is ever
     * built on a machine.
     */
    private async programsReady(root: THREE.Object3D, camera: THREE.Camera, among: THREE.Scene | null): Promise<void> {
        if (this.disposed) return;
        const waits = [this.renderer.compileAsync(root, camera, among)];
        if (among) {
            // Asking is the part that takes time on the page (the programs' text is put together), so the second
            // asking is left to the next frame.
            await this.nextFrame();
            if (this.disposed) return;
            // Only the asking is done with the off-screen picture in place; the waiting is not.
            this.renderer.setRenderTarget(this.offscreen());
            waits.push(this.renderer.compileAsync(root, camera, among));
            this.renderer.setRenderTarget(null);
        }
        // A program that will not build shows up when it is drawn, with its message; nothing more to do here.
        await Promise.all(waits).catch(() => undefined);
    }

    private renderBent(level: number, state: CameraState, aspect: number, style: Style): void {
        const bent = this.offscreen();
        this.renderer.setRenderTarget(bent);
        this.renderer.render(this.scene, this.camera);
        this.renderer.setRenderTarget(null);
        const uniforms = this.bendUniforms;
        const bend = style.distortion;
        uniforms.tScene.value = bent.texture;
        level = this.glitched(level, state.t, bend.glitch);
        uniforms.uStretch.value = clamp01(bend.stretch) * level;
        uniforms.uSmear.value = clamp01(bend.smear) * level;
        uniforms.uSplit.value = clamp01(bend.split) * level;
        uniforms.uShimmer.value = clamp01(bend.shimmer) * level;
        uniforms.uRipple.value = clamp01(bend.ripple) * level;
        uniforms.uTint.value = clamp01(bend.tint) * level;
        uniforms.uFlash.value = clamp01(bend.flash);
        uniforms.uTintMain.value.set(style.wisps.color);
        uniforms.uTintBright.value.set(style.wisps.sparkColor);
        uniforms.uTime.value = state.t;
        uniforms.uAspect.value = aspect;
        // Where the line of travel (or, flying backwards, the line behind) meets the view.
        const facing = this.camera.getWorldDirection(new THREE.Vector3());
        const along = this.projected.set(...state.heading);
        if (along.dot(facing) < 0) along.negate();
        along.multiplyScalar(1000).add(this.camera.position).project(this.camera);
        uniforms.uCentre.value.set(Math.min(1.5, Math.max(-0.5, along.x * 0.5 + 0.5)), Math.min(1.5, Math.max(-0.5, along.y * 0.5 + 0.5)));
        this.renderer.render(this.bendScene, this.flatCamera);
    }

    /**
     * A level that flickers while part way on: it jitters, sometimes drops almost out and sometimes catches near
     * full; fully on or off it is left alone. Worked out from the move's clock, so a held frame stays the same.
     */
    private glitched(level: number, time: number, glitch: number): number {
        const amount = clamp01(glitch);
        const partWay = 4 * level * (1 - level);
        if (amount <= 0 || partWay <= 0) return level;
        const chance = (n: number) => {
            const x = Math.sin(n * 12.9898) * 43758.5453;
            return x - Math.floor(x);
        };
        const tick = Math.floor(time * 24);
        const held = Math.floor(time * 7);
        let out = level + amount * partWay * 0.5 * (chance(tick) - 0.5);
        const event = chance(held + 0.37);
        if (event < 0.22 * amount * partWay) out *= 0.15;
        else if (event > 1 - 0.14 * amount * partWay) out = Math.max(out, 0.9);
        return clamp01(out);
    }

    private fit(): { width: number; height: number } {
        const width = Math.max(1, this.canvas.clientWidth);
        const height = Math.max(1, this.canvas.clientHeight);
        const ratio = this.renderer.getPixelRatio();
        if (this.canvas.width !== Math.floor(width * ratio) || this.canvas.height !== Math.floor(height * ratio)) this.renderer.setSize(width, height, false);
        return { width, height };
    }

    /**
     * Draw one frame of the camera, with the effects in the given style's look. `sun` is the unit direction towards
     * the sun. It is the only light on a planet besides its ambient, so the side turned from it is night. `bound` is
     * the body a move is going to, if one is playing: its planet is read in from the moment the move starts.
     */
    render(state: CameraState, style: Style, sun: Vec3, bound: string | null = null): void {
        if (this.disposed) return;
        const { width, height } = this.fit();
        const camera = this.camera;
        camera.position.set(...state.pos);
        camera.up.set(0, 1, 0);
        camera.lookAt(...state.target);
        camera.rotateZ((state.roll + state.lean + state.shake[2]) * RAD);
        camera.rotateY(state.shake[0] * RAD);
        camera.rotateX(state.shake[1] * RAD);
        const aspect = width / height;
        const fov = state.fov + state.kick;
        // A shot's field of view is the frame's, top to bottom. A window narrower than the frame fits it on its width,
        // so the lens opens further up and down to keep the frame's sides at the window's.
        camera.fov = aspect >= FRAME_ASPECT ? fov : (2 * Math.atan(Math.tan((fov * RAD) / 2) * (FRAME_ASPECT / aspect))) / RAD;
        camera.aspect = aspect;
        // The lens is shifted, not the camera turned, so the target lands on its screen point with a level horizon.
        // The shift is a share of the frame, not of the window.
        const frameWidth = Math.min(width, height * FRAME_ASPECT);
        const frameHeight = Math.min(height, width / FRAME_ASPECT);
        camera.setViewOffset(width, height, (-state.hero[0] * frameWidth) / 2, (state.hero[1] * frameHeight) / 2, width, height);

        const sky = skyNow();
        if (sky !== this.skyShown) this.showSky(sky);
        // Dust and effects ride with the camera, which keeps them precise far from the origin. The stars are
        // directions and need no moving; they are only told the size of the picture, which sets how fine they are drawn.
        this.starUniforms.uViewport.value.set(this.canvas.width, this.canvas.height);
        this.starUniforms.uScale.value = this.canvas.height / 1080;
        this.dust.position.copy(camera.position);
        this.wrapDust(state.pos);
        this.sunDirection.set(...sun);
        this.sun.position.copy(this.sunDirection);
        this.choosePlanets(state, bound);
        const drawnAt = performance.now();
        // Capped so a waking window does not jump the clouds forward.
        if (this.lastDrawn) {
            this.planetClock += Math.min(0.1, (drawnAt - this.lastDrawn) / 1000);
            // The shortest gap is the display's own; it is let drift up a little each frame so a slower display, or
            // the pauses of a scene at rest, are followed too.
            this.frameTime = Math.max(2, Math.min(drawnAt - this.lastDrawn, this.frameTime * 1.05));
        }
        this.lastDrawn = drawnAt;
        // The stars' slow twinkle runs on the same clock.
        this.starUniforms.uTime.value = this.planetClock;
        for (const slot of this.planetSlots.values()) slot.full?.update(this.planetClock, camera, this.sunDirection);
        this.faceTravel(state);
        this.drawMosaic(state, style.mosaic, style.distortion.glitch);
        this.drawWisps(state, style.wisps);
        this.drawStreaks(state, style.streaks);
        this.marks.update(camera, { width, height, frameWidth, frameHeight });
        if (!this.warmed) {
            // Once, now that every effect exists: the mosaic, streaks and wisps in the scene, and the two flat passes.
            this.warmed = true;
            void this.programsReady(this.scene, camera, this.scene);
            void this.programsReady(this.bendScene, this.flatCamera, null);
            void this.programsReady(this.vignetteScene, this.flatCamera, null);
        }
        const level = state.ftl;
        if (level > 0.001 && Object.values(style.distortion).some((strength) => strength > 0)) this.renderBent(level, state, width / height, style);
        else this.renderer.render(this.scene, camera);
        this.drawVignette(level, style.vignette);
    }

    private drawVignette(level: number, look: Style["vignette"]): void {
        const [edges, centre] = [clamp01(look.edges) * level, clamp01(look.centre) * level];
        if (edges <= 0.001 && centre <= 0.001) return;
        this.vignetteUniforms.uEdges.value = edges;
        this.vignetteUniforms.uCentre.value = centre;
        const autoClear = this.renderer.autoClear;
        this.renderer.autoClear = false;
        this.renderer.render(this.vignetteScene, this.flatCamera);
        this.renderer.autoClear = autoClear;
    }

    /** Keep every dust mote in a cube round the camera by wrapping it. Stored relative to the camera. */
    private wrapDust(centre: Vec3): void {
        const attribute = this.dust.geometry.getAttribute("position") as THREE.BufferAttribute;
        const array = attribute.array as Float32Array;
        for (let i = 0; i < array.length; i++) {
            const offset = this.dustHome[i] - centre[i % 3];
            array[i] = offset - DUST_SIDE * Math.round(offset / DUST_SIDE);
        }
        attribute.needsUpdate = true;
    }

    /** Lines streaming past along the real direction of travel, longer and brighter with faster-than-light. */
    private drawStreaks(state: CameraState, look: Style["streaks"]): void {
        const lines = this.streaks;
        const count = Math.min(STREAK_MOST, Math.max(0, Math.round(look.count)));
        lines.visible = state.ftl > 0.001 && count > 0 && look.opacity > 0;
        if (!lines.visible) return;
        (lines.material as THREE.LineBasicMaterial).opacity = Math.min(1, look.opacity) * state.ftl;
        lines.geometry.setDrawRange(0, count * 2);
        const attribute = lines.geometry.getAttribute("position") as THREE.BufferAttribute;
        const array = attribute.array as Float32Array;
        const flow = state.t * 2.2;
        const length = Math.min(6, look.length) + Math.max(0, look.length - 6) * state.ftl * state.ftl;
        for (let i = 0; i < count; i++) {
            const angle = this.streakSeeds[i * 4];
            const radius = this.streakSeeds[i * 4 + 1];
            const along = ((this.streakSeeds[i * 4 + 2] + flow) % 1) * STREAK_DEPTH - STREAK_DEPTH / 2;
            const x = Math.cos(angle) * radius;
            const y = Math.sin(angle) * radius;
            array.set([x, y, -along, x, y, -along - length * this.streakSeeds[i * 4 + 3]], i * 6);
        }
        attribute.needsUpdate = true;
        lines.position.copy(this.camera.position);
        lines.quaternion.copy(this.travel);
    }

    /** The rotation that lays local +z along the direction of travel, with the side axis kept level. */
    private faceTravel(state: CameraState): void {
        const [x, y, z] = this.travelAxes;
        z.set(...state.heading).normalize();
        x.set(0, 1, 0).cross(z);
        if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
        x.normalize();
        y.crossVectors(z, x);
        this.travel.setFromRotationMatrix(this.travelBasis.makeBasis(x, y, z));
    }

    private drawWisps(state: CameraState, look: Style["wisps"]): void {
        const smoke = clamp01(look.opacity) * state.ftl;
        const spark = clamp01(look.sparks) * state.ftl;
        this.wisps.visible = smoke > 0.001 || spark > 0.001;
        if (!this.wisps.visible) return;
        this.wisps.position.copy(this.camera.position);
        const uniforms = this.wispUniforms;
        const [x, y, z] = this.travelAxes;
        uniforms.uSide.value.copy(x);
        uniforms.uUp.value.copy(y);
        uniforms.uTravel.value.copy(z);
        uniforms.uTime.value = state.t;
        uniforms.uSmokeLevel.value = smoke;
        uniforms.uSparkLevel.value = spark;
        uniforms.uSmoke.value.set(look.color);
        uniforms.uSpark.value.set(look.sparkColor);
        uniforms.uEdge.value = Math.min(1, Math.max(0.02, look.edge));
        uniforms.uThick.value = Math.max(0.05, look.thickness);
        // The layers are tuned for a view 1080 pixels high; finer texture on a bigger one.
        uniforms.uLodBias.value = Math.log2(1080 / Math.max(1, this.canvas.height));
    }

    /** Free everything on the GPU. The stage cannot be used afterwards. */
    dispose(): void {
        this.disposed = true;
        for (const slot of this.planetSlots.values()) this.releasePlanet(slot);
        for (const id of [...this.planetFiles.keys()]) this.dropPlanetFiles(id);
        // Stops the worker and refuses what it had not finished; planets part of the way in then let go of what they hold.
        this.decoder.dispose();
        this.stripSource.dispose();
        for (const root of [this.scene, this.bendScene, this.vignetteScene]) {
            root.traverse((node) => {
                const mesh = node as THREE.Mesh;
                mesh.geometry?.dispose();
                const material = mesh.material;
                if (Array.isArray(material)) material.forEach((m) => m.dispose());
                else material?.dispose();
            });
        }
        this.smoke?.dispose();
        this.hazeMap?.dispose();
        this.bent?.dispose();
        this.renderer.dispose();
    }
}
