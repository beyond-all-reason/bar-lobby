// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT
// A hero region's own clouds: the planet's cloud map made finer over the place the close shots look at.
//
// The planet's cloud map is one picture for the whole planet, so over the hero region, seen close, it is a few
// hundred soft pixels across beside ground that is many times finer. A pack can hold that region's clouds
// made again from the same cloud map: everything the artist drew is kept as drawn, and only what is
// finer than the map can hold is added, taken from the artist's own finest cloud texture made smaller. It is cut
// into tiles the way the ground is, on the same stereographic plane (see region.ts for the projection).
//
// Each tile's picture holds, per pixel: red, how much of it is cloud (the cloud map's cover, finer); green, how
// tall the cloud stands; blue and alpha, which way the wind blows there. This file reads the cover in place of the
// cloud map's wherever a tile reaches, fading back to the map at the run's outer edge, and leaves everything else
// about the cloud layer as it is: its depth, its lighting and its shadows all read the cover through here.
//
// In the region the noise that otherwise breaks the cloud map up (cloudDetail.ts) is turned off: the tiles already
// hold finer cloud than the noise would make, and it is the artist's kind.
//
// The tiles are in the cloud layer's own space, so they turn with it. The layer of a planet that has them sways a
// few degrees instead of going round (HERO_CLOUD_SWAY in planet.ts), so they stay over the region.
import * as THREE from "three";
import { type PlanetDecoder } from "./decode";
import { closeStrips, stripTexture, STRIP_PIXELS } from "./strips";
import { CLOUD_DETAIL } from "./cloudDetail";
import { regionAxes } from "./region";

/** The most tiles of hero cloud a planet can have: each is a texture of the cloud layer's shader. */
export const MAX_HERO_CLOUD_TILES = 4;

/** What describes one tile of hero cloud: clouds.json beside clouds.png. */
export interface HeroCloudFile {
    format?: string;
    file?: string;
    centre: { latDeg: number; lonDeg: number };
    widthDeg?: number;
    pixelsWide?: number;
    pixelsHigh?: number;
    projection: { type: string; planeHalfExtents?: [number, number] };
    tile?: { index?: number; of?: number; planeRect?: { xMin: number; xMax: number; yMin: number; yMax: number } } | null;
}

export interface HeroCloudTile {
    texture: THREE.Texture;
    /** The tile's rectangle of the projection's plane: xMin, xMax, yMin, yMax. */
    rect: THREE.Vector4;
}

export interface HeroClouds {
    tiles: HeroCloudTile[];
    centre: THREE.Vector3;
    east: THREE.Vector3;
    north: THREE.Vector3;
    /** The run's rectangle of the plane: the union of its tiles'. */
    run: THREE.Vector4;
    /** How many of a tile's pixels fall on one of the cloud map's, so a coarse read of the map is a coarse read of a tile. */
    finer: number;
    /** The angle one of a tile's pixels spans on the ball, near the run's centre. */
    pixelAngle: number;
}

const plainName = (name: unknown): name is string => typeof name === "string" && /^[A-Za-z0-9._-]+$/.test(name) && !name.startsWith(".");
const plainFolder = (name: unknown): name is string => typeof name === "string" && /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)?$/.test(name) && !name.split("/").some((part) => part.startsWith("."));

/**
 * Load a planet's hero cloud tiles: `folders` are paths beside planet.json, each holding clouds.json and the picture
 * it names. Tiles of one run only (the first tile's): one with another centre or projection is left out. Null if
 * none could be read. The cloud map's width is for working out how much finer the tiles are.
 */
export async function loadHeroClouds(folder: string, folders: readonly unknown[], cloudMapWidth: number, anisotropy: number, decoder: PlanetDecoder): Promise<HeroClouds | null> {
    const tiles: HeroCloudTile[] = [];
    let first: HeroCloudFile | null = null;
    let pixelPlane = 0;
    for (const name of folders.slice(0, MAX_HERO_CLOUD_TILES)) {
        if (!plainFolder(name)) {
            console.warn(`Hero cloud folder "${String(name)}" is not a plain path beside planet.json, so it was not loaded.`);
            continue;
        }
        const base = `${folder}${name}/`;
        try {
            const head = await fetch(`${base}clouds.json`, { cache: "no-store" });
            if (!head.ok) {
                console.warn(`No hero cloud description at ${base}clouds.json.`);
                continue;
            }
            const data = (await head.json()) as HeroCloudFile;
            const [halfX, halfY] = data.projection?.planeHalfExtents ?? [0, 0];
            const rect = data.tile?.planeRect ?? { xMin: -halfX, xMax: halfX, yMin: -halfY, yMax: halfY };
            const file = data.file ?? "clouds.png";
            if (data.projection?.type !== "stereographic" || !(halfX > 0) || !(halfY > 0) || !plainName(file) || !(rect.xMax > rect.xMin) || !(rect.yMax > rect.yMin)) {
                console.warn(`The hero clouds at ${base} are not a stereographic tile this can place, so they were not loaded.`);
                continue;
            }
            if (
                first &&
                (first.centre.latDeg !== data.centre.latDeg ||
                    first.centre.lonDeg !== data.centre.lonDeg ||
                    first.projection.planeHalfExtents?.[0] !== halfX ||
                    first.projection.planeHalfExtents?.[1] !== halfY)
            ) {
                console.warn(`The hero clouds at ${base} are not of the same run as the first, so they were left out.`);
                continue;
            }
            const picture = await fetch(base + file, { cache: "no-store" });
            if (!picture.ok) {
                console.warn(`No hero cloud picture at ${base}${file}.`);
                continue;
            }
            const decoded = await decoder.decode(await picture.blob(), { limit: 16384, raw: true, stripPixels: STRIP_PIXELS });
            const texture = stripTexture(decoded, { colorSpace: THREE.NoColorSpace, wrapS: THREE.ClampToEdgeWrapping, anisotropy });
            texture.wrapT = THREE.ClampToEdgeWrapping;
            first ??= data;
            const wide = Number(data.pixelsWide) || (texture.image as { width: number }).width;
            pixelPlane = (rect.xMax - rect.xMin) / wide;
            tiles.push({ texture, rect: new THREE.Vector4(rect.xMin, rect.xMax, rect.yMin, rect.yMax) });
        } catch (error) {
            console.warn(`The hero clouds at ${base} could not be read; the cloud map is used there.`, error);
        }
    }
    if (!first || tiles.length === 0) return null;
    const axes = regionAxes(first.centre.latDeg, first.centre.lonDeg);
    const run = new THREE.Vector4(Math.min(...tiles.map((t) => t.rect.x)), Math.max(...tiles.map((t) => t.rect.y)), Math.min(...tiles.map((t) => t.rect.z)), Math.max(...tiles.map((t) => t.rect.w)));
    // Near the centre a plane unit is a radian on the ball: x is 2 tan(angle / 2).
    const tileAngle = pixelPlane;
    const mapAngle = (2 * Math.PI) / Math.max(1, cloudMapWidth);
    return { tiles, centre: axes.centre, east: axes.east, north: axes.north, run, finer: Math.max(1, mapAngle / Math.max(tileAngle, 1e-12)), pixelAngle: Math.max(tileAngle, 1e-12) };
}

export function disposeHeroClouds(hero: HeroClouds | null | undefined): void {
    for (const tile of hero?.tiles ?? []) {
        closeStrips(tile.texture);
        tile.texture.dispose();
    }
}

/**
 * How much of a direction a tile's cover is used, and its share against the others where two overlap: shares that
 * add to one across an overlap, falling to nothing at the run's outer edge over `edge` of the plane. The same sums
 * as the shader's, for tests.
 */
export function heroCloudShares(hero: Pick<HeroClouds, "tiles" | "run">, x: number, y: number, edge: number): number[] {
    const raw = hero.tiles.map(({ rect }) => {
        if (x < rect.x || x > rect.y || y < rect.z || y > rect.w) return 0;
        // Along a side a tile shares with another the share runs across the whole overlap; an outer side is 1.
        const lowShared = rect.z > hero.run.z + 1e-12;
        const highShared = rect.w < hero.run.w - 1e-12;
        const overlapLow = lowShared ? overlapBelow(hero, rect) : 0;
        const overlapHigh = highShared ? overlapAbove(hero, rect) : 0;
        const low = lowShared && overlapLow > 0 ? Math.min(1, Math.max(0, (y - rect.z) / overlapLow)) : 1;
        const high = highShared && overlapHigh > 0 ? Math.min(1, Math.max(0, (rect.w - y) / overlapHigh)) : 1;
        return low * high;
    });
    const sum = raw.reduce((a, b) => a + b, 0);
    const outer = Math.min(1, Math.max(0, Math.min(x - hero.run.x, hero.run.y - x, y - hero.run.z, hero.run.w - y) / Math.max(edge, 1e-12)));
    const fade = outer * outer * (3 - 2 * outer);
    return raw.map((w) => (sum > 0 ? (w / sum) * fade : 0));
}

function overlapBelow(hero: Pick<HeroClouds, "tiles">, rect: THREE.Vector4): number {
    // The tile below: the one whose top is inside this one, the overlap its top less this one's bottom.
    let best = 0;
    for (const other of hero.tiles) if (other.rect !== rect && other.rect.w > rect.z && other.rect.w < rect.w) best = Math.max(best, other.rect.w - rect.z);
    return best;
}

function overlapAbove(hero: Pick<HeroClouds, "tiles">, rect: THREE.Vector4): number {
    let best = 0;
    for (const other of hero.tiles) if (other.rect !== rect && other.rect.z < rect.w && other.rect.z > rect.z) best = Math.max(best, rect.w - other.rect.z);
    return best;
}

interface Shader {
    uniforms: Record<string, THREE.IUniform>;
    vertexShader: string;
    fragmentShader: string;
}

function swap(source: string, anchor: string, text: string, all = false): string {
    if (!source.includes(anchor)) throw new Error(`Hero clouds shader: expected to find "${anchor}". The cloud layer's shader has changed.`);
    return all ? source.split(anchor).join(text) : source.replace(anchor, () => text);
}

/** How far in from the run's outer edge the tiles fade to the cloud map, as a share of the run's narrower side. */
export const HERO_CLOUD_EDGE = 0.06;

/** How tall the thickest cloud is lit as, in planet radii (about five kilometres on an Earth), and the darkest its shaded sides go. */
export const HERO_CLOUD_RELIEF = 0.0008;
export const HERO_CLOUD_DARK = 0.45;

/**
 * Read the hero tiles' cover in place of the cloud map's in the cloud layer's shader. Call from its onBeforeCompile
 * after patchCloudDetail (this rewrites that one's reads of the map). The layer must be a ball of radius 1 in its own
 * space, as cloudDetail.ts needs.
 */
export function patchHeroClouds(shader: Shader, hero: HeroClouds): void {
    const n = hero.tiles.length;
    const ramps = hero.tiles.map(({ rect }) => {
        const lowShared = rect.z > hero.run.z + 1e-12;
        const highShared = rect.w < hero.run.w - 1e-12;
        return new THREE.Vector4(lowShared ? overlapBelow(hero, rect) : 0, highShared ? overlapAbove(hero, rect) : 0, 0, 0);
    });
    const edge = HERO_CLOUD_EDGE * Math.min(hero.run.y - hero.run.x, hero.run.w - hero.run.z);
    Object.assign(shader.uniforms, {
        uHeroCloud: { value: hero.tiles.map((t) => t.texture) },
        uHeroCloudRect: { value: hero.tiles.map((t) => t.rect) },
        uHeroCloudRamp: { value: ramps },
        uHeroCloudRun: { value: hero.run },
        uHeroCloudAxes: { value: new THREE.Matrix3().set(hero.centre.x, hero.east.x, hero.north.x, hero.centre.y, hero.east.y, hero.north.y, hero.centre.z, hero.east.z, hero.north.z) },
        // x: the outer fade's width on the plane; y: how many levels finer a tile is than the map; z: one over the
        // angle a tile's pixel spans, for its level of detail on screen.
        uHeroCloudLook: { value: new THREE.Vector4(edge, Math.log2(hero.finer), 1 / hero.pixelAngle, 0) },
    });
    const reads = hero.tiles
        .map(
            (_, i) => `
    {
        vec4 r = uHeroCloudRect[${i}];
        if (p.x >= r.x && p.x <= r.y && p.y >= r.z && p.y <= r.w) {
            vec4 ramp = uHeroCloudRamp[${i}];
            float w = (ramp.x > 0.0 ? clamp((p.y - r.z) / ramp.x, 0.0, 1.0) : 1.0) * (ramp.y > 0.0 ? clamp((r.w - p.y) / ramp.y, 0.0, 1.0) : 1.0);
            vec2 uv = vec2((p.x - r.x) / (r.y - r.x), (p.y - r.z) / (r.w - r.z));
            cover += w * textureLod(uHeroCloud[${i}], uv, lod).r;
            weights += w;
        }
    }`
        )
        .join("");
    const sharp = hero.tiles
        .map(
            (_, i) => `
    {
        vec4 r = uHeroCloudRect[${i}];
        if (p.x >= r.x && p.x <= r.y && p.y >= r.z && p.y <= r.w) {
            vec4 ramp = uHeroCloudRamp[${i}];
            float w = (ramp.x > 0.0 ? clamp((p.y - r.z) / ramp.x, 0.0, 1.0) : 1.0) * (ramp.y > 0.0 ? clamp((r.w - p.y) / ramp.y, 0.0, 1.0) : 1.0);
            vec2 size = vec2(r.y - r.x, r.w - r.z);
            found += w * textureGrad(uHeroCloud[${i}], (p - r.xz) / size, across / size, down / size).rg;
            weights += w;
        }
    }`
        )
        .join("");
    const pars = `
uniform sampler2D uHeroCloud[${n}];
uniform vec4 uHeroCloudRect[${n}];
uniform vec4 uHeroCloudRamp[${n}];
uniform vec4 uHeroCloudRun;
uniform mat3 uHeroCloudAxes;
uniform vec4 uHeroCloudLook;
float cloudHeroShare = 0.0;
// Where a direction from the layer's centre falls on the tiles' plane (see region.ts), and how far into the run.
vec3 cloudHeroPlane(vec3 d) {
    vec3 local = d * uHeroCloudAxes;
    float k = 2.0 / max(1.0 + local.x, 1e-4);
    vec2 p = vec2(local.y, local.z) * k;
    vec4 run = uHeroCloudRun;
    float inward = min(min(p.x - run.x, run.y - p.x), min(p.y - run.z, run.w - p.y));
    float fade = local.x > 0.0 ? smoothstep(0.0, uHeroCloudLook.x, inward) : 0.0;
    return vec3(p, fade);
}
// The cover at a direction: the tiles' where they reach, the map's (as given) elsewhere and at their outer edge.
// lod is the tiles' level of detail: always given, since this is read inside branches where the card cannot work it out.
float cloudHeroCover(float mapCover, vec3 d, float lod) {
    vec3 at = cloudHeroPlane(d);
    if (at.z <= 0.0) return mapCover;
    vec2 p = at.xy;
    float cover = 0.0, weights = 0.0;
    ${reads}
    if (weights <= 0.0) return mapCover;
    return mix(mapCover, cover / weights, at.z);
}
// Cover and thickness as sharp as the tiles have them. across and down are how far the place moves from one screen
// pixel to the next, worked out before any branch; with them the card filters along the slant of a low view.
vec2 cloudHeroSharp(vec2 p, vec2 across, vec2 down) {
    vec2 found = vec2(0.0);
    float weights = 0.0;
    ${sharp}
    return weights > 0.0 ? found / weights : vec2(0.0);
}`;
    let fragment = swap(shader.fragmentShader, "#include <common>", `#include <common>${pars}`);
    // The main read of the map, and before it the noise's strength, which is turned off where the tiles are.
    const mainRead = "vec4 sampledDiffuseColor = texture2D( map, vMapUv + cloudDetailPull );";
    fragment = swap(
        fragment,
        mainRead,
        `vec3 cloudHeroAt = cloudHeroPlane(vCloudDetailAt);
    cloudHeroShare = cloudHeroAt.z;
    vec2 cloudHeroAcross = dFdx(cloudHeroAt.xy), cloudHeroDown = dFdy(cloudHeroAt.xy);
    cloudDetailK *= 1.0 - cloudHeroShare;
    cloudDetailPull *= 1.0 - cloudHeroShare;
    ${mainRead}
    float cloudHeroSheet = 0.0, cloudHeroLit = 1.0;
    if (cloudHeroShare > 0.0) {
        vec2 cloudHeroHere = cloudHeroSharp(cloudHeroAt.xy, cloudHeroAcross, cloudHeroDown);
        cloudHeroSheet = cloudHeroHere.r;
        // The cloud's own slopes, from how its thickness changes east and north: over a tile's pixel, or a screen's
        // where that is larger. Lit against how a flat sheet there would be, so the layer's own light still rules.
        float cloudHeroStep = max(1.0 / uHeroCloudLook.z, 0.5 * min(length(cloudHeroAcross), length(cloudHeroDown)));
        float cloudHeroEast = cloudHeroSharp(cloudHeroAt.xy + vec2(cloudHeroStep, 0.0), cloudHeroAcross, cloudHeroDown).g - cloudHeroHere.g;
        float cloudHeroNorth = cloudHeroSharp(cloudHeroAt.xy + vec2(0.0, cloudHeroStep), cloudHeroAcross, cloudHeroDown).g - cloudHeroHere.g;
        vec3 cloudHeroFacing = normalize(vCloudDetailAt - (uHeroCloudAxes[1] * cloudHeroEast + uHeroCloudAxes[2] * cloudHeroNorth) * (HERO_CLOUD_RELIEF / cloudHeroStep));
        float cloudHeroLevel = dot(normalize(vCloudDetailAt), uCloudSun);
        // A level top is lit as the layer is, however low the sun; slopes towards it are brighter, slopes away darker.
        cloudHeroLit = clamp(1.0 + (dot(cloudHeroFacing, uCloudSun) - cloudHeroLevel) / max(cloudHeroLevel, 0.2), HERO_CLOUD_DARK, 1.8);
        cloudHeroLit = mix(1.0, cloudHeroLit, clamp(cloudHeroHere.g * 1.5, 0.0, 1.0));
        sampledDiffuseColor.a = mix(sampledDiffuseColor.a, cloudHeroSheet, cloudHeroShare);
    }`
            .replace("HERO_CLOUD_RELIEF", HERO_CLOUD_RELIEF.toFixed(6))
            .replace("HERO_CLOUD_DARK", HERO_CLOUD_DARK.toFixed(3))
    );
    // The tiles are lit from their own thickness. The detail's lumps, made from how the cloud changes from one screen
    // pixel to the next, only turned the thinnest edges to face anywhere: black and white specks round every cloud.
    fragment = swap(
        fragment,
        "        // Greyer at ragged edges, and greyer low down",
        "        cloudDetailHeight = mix(cloudDetailHeight, 1.0, cloudHeroShare);\n        // Greyer at ragged edges, and greyer low down"
    );
    // The tiles' own light and rim are in the detail's piece, which is otherwise skipped where noise and depth are off.
    fragment = swap(fragment, "if (cloudDetailK > 0.002 || cloudSlabOn > 0.002) {", "if (cloudDetailK > 0.002 || cloudSlabOn > 0.002 || cloudHeroShare > 0.0) {");
    // What the walk down through the layer makes of the cloud is far softer than the tiles, so in the region the sheet
    // itself is drawn, sharp. It fades out where it is seen exactly edge on, and its far side, past the horizon, stays undrawn.
    fragment = swap(
        fragment,
        "diffuseColor.a = cloudDetailCover;",
        `diffuseColor.a = mix(cloudDetailCover, cloudHeroSheet * opacity, cloudHeroShare);
        // The rim of the ball, its last few pixels, is not drawn at all, and the sheet fades out just before it. How
        // far the place moves from pixel to pixel means nothing there, and even faded to nearly nothing those pixels
        // left dark dashes along the horizon. (The last pixel is about 0.035 off edge on, so the band is several.)
        if (cloudHeroShare > 0.0) {
            if (cloudSlabInto > -0.09) discard;
            diffuseColor.a *= smoothstep(0.09, 0.15, -cloudSlabInto);
        }`
    );
    fragment = swap(
        fragment,
        `mix(${CLOUD_DETAIL.slab.dark.toFixed(3)}, 1.0, cloudSlabSunlit);`,
        `mix(mix(${CLOUD_DETAIL.slab.dark.toFixed(3)}, 1.0, cloudSlabSunlit), cloudHeroLit, cloudHeroShare);`
    );
    // The detail's coarse read, and the reads down through the layer and towards the sun.
    fragment = swap(fragment, "textureLod(map, vMapUv + cloudDetailPull, 2.0).a", "cloudHeroCover(textureLod(map, vMapUv + cloudDetailPull, 2.0).a, vCloudDetailAt, 2.0 + uHeroCloudLook.y)");
    fragment = swap(
        fragment,
        "textureLod(map, vMapUv + cloudDetailPull + cloudSlabAside, cloudSlabCoarse).a",
        "cloudHeroCover(textureLod(map, vMapUv + cloudDetailPull + cloudSlabAside, cloudSlabCoarse).a, cloudSlabAt / cloudSlabOut, cloudSlabCoarse + uHeroCloudLook.y)"
    );
    fragment = swap(
        fragment,
        "textureLod(map, vMapUv + cloudDetailPull + cloudSlabSunAside, cloudSlabCoarse).a",
        "cloudHeroCover(textureLod(map, vMapUv + cloudDetailPull + cloudSlabSunAside, cloudSlabCoarse).a, cloudSlabSunward / cloudSlabSunOut, cloudSlabCoarse + uHeroCloudLook.y)"
    );
    shader.fragmentShader = fragment;
}
