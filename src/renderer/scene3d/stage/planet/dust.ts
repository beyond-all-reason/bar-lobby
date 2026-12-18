// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Wind-blown dust over the dry ground of a region patch (see region.ts), as it shows from as far off as a planet is
// seen from.
//
// The close shots stand about a third of a planet radius above the ground: on a planet the size of Earth, two
// thousand kilometres up, where one screen pixel is two kilometres of ground or more. Nothing of dust that is small
// or quick can be seen from there: not a grain, a gust, a dust devil or a dune's ripple. What does show from orbit is
// dust as weather: a veil hundreds of kilometres long, soft-edged, the colour of the ground it came off, faintly
// streaked along the wind, lying thick against the windward foot of a range and leaking through its gaps, with the
// crests standing out of it, and thicker towards the horizon, where it is looked along and not down through.
//
// So nothing here is made of noise. Where the haze lies, how it is streaked and which way the ground steers the wind
// are all worked out beforehand from the region's own terrain and kept in one small picture beside the patch:
//     <planet>/regions/<name>/dust.json
//     <planet>/regions/<name>/dust.png      red    where the haze lies
//                                           green  its streaks (0.5 is the haze's own strength there)
//                                           blue   the wind towards the east,  0.5 + 0.5 x (-1..1)
//                                           alpha  the wind towards the north, 0.5 + 0.5 x (-1..1)
// in the patch's own projection, row 0 north, whatever the picture's size. dust.json says which patch it was made
// for, and it is left out if the patch beside it is no longer that one. A region without a dust.json has no dust.
//
// The haze's shape does not move or change. The one thing that moves is its streaks, which slide downwind inside it,
// and slowly: weather drifts, as the planet's clouds do, at a pace that shows only if watched. See DUST.
//
// It is part of the ground's own shader, not a shell above it like the clouds. A real dust layer is a few
// kilometres deep, a pixel or two from here, so a shell would give no depth that could be seen, and it would cut a
// hard line where it met high ground. What a layer does that paint on the ground does not is done here instead: the
// haze is lit as a smooth layer of its own (the ground's slopes are hidden under it, not shaded through it) and it
// thickens towards the horizon.

import * as THREE from "three";
import { plainPath } from "../../paths";
import { mainThreadDecoder } from "./decode";
import type { PlanetDecoder } from "./decode";
import { regionAxes } from "./region";
import type { RegionPatch } from "./region";
import { STRIP_PIXELS, closeStrips, stripTexture } from "./strips";

/** How a region's dust looks. A dust.json may give its own values for any of these under "look". */
export const DUST = {
    /** How much the thickest haze hides when looked straight down through: 1 hides about two thirds of the ground. */
    amount: 0.8,
    /** How much of the haze's strength is in its streaks: 0 is an even veil. */
    streaks: 0.85,
    /** How much thicker it gets towards the horizon, as a share of what a real layer would (1). */
    horizon: 0.4,
    /** How far it hides the ground's relief beneath it: at 1 thick haze is lit as a smooth layer. */
    soften: 0.85,
    /** How fast the streaks slide downwind at full wind, in degrees of arc a second. */
    drift: 1 / 32,
    /** How far a streak slides before it is faded out and begun again upwind, in degrees of arc. */
    reach: 5,
};
export type DustLook = typeof DUST;

/**
 * What no dust.json can go past, so that dust stays weather. The planet's clouds cross a degree in about sixteen
 * seconds; dust is carried by lower, slower air, and at most this fast. A streak that began again too soon, or after
 * too short a slide, would pulse.
 */
export const DUST_LIMITS = { drift: 1 / 25, reach: 3, turnSeconds: 100 };

const RAD = Math.PI / 180;
/** The widest a dust map is held at. It is soft all over: a wider one would show nothing more. */
const MAX_DUST_WIDTH = 4096;
/**
 * A layer looked along is thicker than looked down through by one over this at the most: two and a half times.
 * A real layer goes on thickening to the horizon; here that turned the far haze into flat slabs with hard sides.
 */
const GLANCE_FLOOR = 0.4;
/** The most of the ground that haze hides, however thick: some of the ground always shows through. */
const VEIL_MOST = 0.8;

/** The parts of a dust.json that are read here. */
export interface DustFile {
    format?: string;
    madeFor?: { centre?: { latDeg: number; lonDeg: number }; planeHalfExtents?: number[] };
    file?: string;
    /** sRGB, 0..1. */
    colour?: number[];
    look?: Partial<DustLook>;
    /**
     * In place of one map: several, each made for a different patch. The region's folder holds whichever patch was
     * sent to it last, and while a region is being worked on that changes from hour to hour.
     */
    maps?: DustFile[];
}

export interface DustMap {
    texture: THREE.Texture;
    /** The dust's colour, in the colour space the shader works in. */
    colour: THREE.Color;
    look: DustLook;
}

/** DUST with a dust.json's own values over it, each kept within what is sensible and within DUST_LIMITS. */
export function dustLook(over: Partial<DustLook> | undefined | null): DustLook {
    const pick = (key: keyof DustLook, least: number, most: number) => {
        const value = Number(over?.[key]);
        return Math.min(most, Math.max(least, Number.isFinite(value) && over?.[key] != null ? value : DUST[key]));
    };
    const drift = pick("drift", 0, DUST_LIMITS.drift);
    return {
        amount: pick("amount", 0, 4),
        streaks: pick("streaks", 0, 1),
        horizon: pick("horizon", 0, 1),
        soften: pick("soften", 0, 1),
        drift,
        // Long enough that a streak is not begun again sooner than DUST_LIMITS.turnSeconds.
        reach: Math.max(pick("reach", DUST_LIMITS.reach, 20), drift * DUST_LIMITS.turnSeconds),
    };
}

/** Whether a dust map was made for this patch: the same centre and the same extent. */
export function dustMatches(region: Pick<RegionPatch, "centre" | "half">, madeFor: DustFile["madeFor"]): boolean {
    const centre = madeFor?.centre;
    const extents = madeFor?.planeHalfExtents;
    if (!centre || !Number.isFinite(centre.latDeg) || !Number.isFinite(centre.lonDeg) || !Array.isArray(extents) || extents.length < 2) return false;
    const there = regionAxes(centre.latDeg, centre.lonDeg).centre;
    // Within a hundredth of a degree, and a thousandth of the extent.
    return there.dot(region.centre) > Math.cos(0.01 * RAD) && Math.abs(extents[0] - region.half.x) < region.half.x * 1e-3 && Math.abs(extents[1] - region.half.y) < region.half.y * 1e-3;
}

/** The map in a dust.json that was made for this patch, if it holds one. */
export function dustFor(region: Pick<RegionPatch, "centre" | "half">, data: DustFile | null | undefined): DustFile | null {
    const entries = Array.isArray(data?.maps) ? data.maps : data ? [data] : [];
    return entries.find((entry) => dustMatches(region, entry?.madeFor)) ?? null;
}

/**
 * How far a streak slides across the patch's picture, east and north, as shares of its width and height, and how
 * many times a second it is begun again. A degree of arc at the patch's centre is one degree's worth of the
 * projection plane, and the picture is two half-extents across.
 */
export function dustFlow(half: { x: number; y: number }, look: DustLook): THREE.Vector3 {
    const plane = look.reach * RAD;
    return new THREE.Vector3(plane / (2 * half.x), plane / (2 * half.y), look.reach > 0 ? look.drift / look.reach : 0);
}

/**
 * Load a region's dust from `<folder>regions/<name>/`, for the patch already loaded from there. Null if the region
 * has none, which is the usual case and is not worth a warning, or if what is there cannot be used, which is.
 */
export async function loadDust(folder: string, name: string, region: RegionPatch, anisotropy = 4, decoder: PlanetDecoder = mainThreadDecoder): Promise<DustMap | null> {
    try {
        if (!plainPath(name) || name.includes("/")) return null;
        const base = `${folder}regions/${name}/`;
        const response = await fetch(`${base}dust.json`, { cache: "no-store" });
        if (!response.ok) return null;
        const data = dustFor(region, (await response.json()) as DustFile);
        if (!data) {
            console.warn(`No dust map at ${base} was made for the region now there, so no dust is shown.`);
            return null;
        }
        const fileName = data.file ?? "dust.png";
        if (!plainPath(fileName) || fileName.includes("/")) {
            console.warn(`Planet dust map "${fileName}" is not a plain file name, so it was not loaded.`);
            return null;
        }
        const file = await fetch(base + fileName, { cache: "no-store" });
        if (!file.ok) {
            console.warn(`No planet dust map at ${base}${fileName}.`);
            return null;
        }
        // As the patch's own pictures are read: flipped as it decodes, so its north edge is v = 1; not premultiplied
        // and its values left as the file has them, since its fourth channel is a direction and not a transparency.
        const decoded = await decoder.decode(await file.blob(), { limit: MAX_DUST_WIDTH, raw: true, stripPixels: STRIP_PIXELS });
        const texture = stripTexture(decoded, { colorSpace: THREE.NoColorSpace, wrapS: THREE.ClampToEdgeWrapping, anisotropy });
        const [r, g, b] = Array.isArray(data.colour) && data.colour.length >= 3 && data.colour.every((v) => Number.isFinite(v)) ? data.colour : [0.5, 0.4, 0.3];
        return { texture, colour: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace), look: dustLook(data.look) };
    } catch (error) {
        console.warn(`The dust for the planet region "${name}" could not be loaded; the region is shown without it.`, error);
        return null;
    }
}

/** Free a dust map's texture. */
export function disposeDust(dust: DustMap | null | undefined): void {
    if (!dust) return;
    closeStrips(dust.texture);
    dust.texture.dispose();
}

/** What tells a surface with dust from one without, for the material's program key. */
export function dustProgramKey(dust: DustMap | null | undefined): string {
    return dust ? "-dust" : "";
}

interface Shader {
    uniforms: Record<string, THREE.IUniform>;
    vertexShader: string;
    fragmentShader: string;
}

const FRAGMENT_PARS = `
uniform sampler2D uDustMap;
uniform vec3 uDustColour;
uniform vec4 uDustLook;
uniform vec3 uDustFlow;`;

// How much haze is over this pixel. Read where the patch has just worked out its own place (regionUv) and how much
// of itself shows there (regionWeight), and laid into the ground's colour before the planet's cloud shadows and
// fog, which fall on dust as they fall on ground.
//
// The streaks are read twice, each a little way up or down the wind from here, the two half a turn apart: as one
// reaches the end of its slide it has faded to nothing and the other is at its strongest, so the streaks go on
// sliding downwind and are never seen to jump back. The haze's own shape (red) is read in place and does not move.
const FRAGMENT_PLACE = `
vec4 dustHere = texture2D(uDustMap, regionUv);
vec2 dustSlide = (dustHere.ba * 2.0 - 1.0) * uDustFlow.xy;
float dustTurn = fract(time * uDustFlow.z);
float dustStreakA = texture2D(uDustMap, regionUv - dustSlide * (dustTurn - 0.5)).g;
float dustStreakB = texture2D(uDustMap, regionUv - dustSlide * (fract(dustTurn + 0.5) - 0.5)).g;
float dustStreak = 2.0 * mix(dustStreakA, dustStreakB, abs(1.0 - 2.0 * dustTurn));
// A layer is thicker looked along than looked down through: by one over the cosine, off the smooth ball and not
// off the ground's own slopes, which would print the terrain into the haze.
float dustAlong = 1.0 / max(dot(normalize(vNormal), normalize(vViewPosition)), ${GLANCE_FLOOR.toFixed(2)});
float dustDepth = uDustLook.x * dustHere.r * mix(1.0, dustStreak, uDustLook.y) * mix(1.0, dustAlong, uDustLook.z);
float dustVeil = ${VEIL_MOST.toFixed(2)} * (1.0 - exp(-dustDepth)) * regionWeight;
sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, uDustColour, dustVeil);
`;

// Haze is lit as what it is, a smooth layer above the ground: under it the ground's slopes give way to the ball's
// own even surface, so hills are hidden by dust and not shaded through it. After the patch has put its own normal in.
const FRAGMENT_SMOOTH = `
normal = normalize(mix(normal, normalize(vNormal) * faceDirection, dustVeil * uDustLook.w));
`;

// And it does not shine: no glint off water or ground comes up through thick dust.
const FRAGMENT_MATT = `
roughnessFactor = mix(roughnessFactor, 1.0, dustVeil);
`;

/** The strings of the surface's shader that the dust is put in front of, each after whatever the patch put there. */
const ANCHORS = {
    place: "diffuseColor *= sampledDiffuseColor;",
    smooth: "#include <clearcoat_normal_fragment_begin>",
    matt: "#include <metalnessmap_fragment>",
    pars: "#include <common>",
};

/**
 * Add a region's dust to a planet's surface shader. Call after patchRegion, whose place on the patch it uses.
 *
 * Dust is an extra: if the shader is not what this expects (no region patch in it, or one of the lines it is put
 * beside has gone), nothing is changed, a warning says so, and the planet is drawn without dust. Returns whether
 * it was added.
 */
export function patchDust(shader: Shader, region: Pick<RegionPatch, "half">, dust: DustMap): boolean {
    const fragment = shader.fragmentShader;
    const needed = ["vec2 regionUv", "float regionWeight", ANCHORS.place, ANCHORS.smooth, ANCHORS.matt, ANCHORS.pars];
    const missing = needed.filter((text) => !fragment.includes(text));
    // The patch's place must have been worked out before the line the dust is put in front of.
    if (missing.length === 0 && fragment.indexOf("vec2 regionUv") > fragment.indexOf(ANCHORS.place)) missing.push("the region's place before the colour is used");
    if (missing.length > 0) {
        console.warn(`Planet dust: the surface shader is not as expected (${missing.join("; ")}), so the planet is drawn without dust.`);
        return false;
    }
    const before = (source: string, find: string, put: string) => source.replace(find, () => `${put}${find}`);
    let next = fragment.replace(ANCHORS.pars, () => `${ANCHORS.pars}${FRAGMENT_PARS}`);
    next = before(next, ANCHORS.place, FRAGMENT_PLACE);
    next = before(next, ANCHORS.smooth, FRAGMENT_SMOOTH);
    next = before(next, ANCHORS.matt, FRAGMENT_MATT);
    shader.fragmentShader = next;
    const look = dust.look;
    Object.assign(shader.uniforms, {
        uDustMap: { value: dust.texture },
        uDustColour: { value: dust.colour },
        uDustLook: { value: new THREE.Vector4(look.amount, look.streaks, look.horizon, look.soften) },
        uDustFlow: { value: dustFlow(region.half, look) },
    });
    return true;
}
