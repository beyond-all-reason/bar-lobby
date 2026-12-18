// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Fine detail for a planet's clouds, close up.
//
// A planet's cloud map covers the whole planet in one picture, so from the close shots its clouds are soft smears
// beside ground that is eight times finer. More pixels are not the answer: a cloud map fine enough would be far too
// large, and clouds drift, so no patch of finer cloud could be pinned over a place. What games do instead is keep
// the coarse map for where the cloud is and how thick, and break it up with a small picture of noise that repeats:
// the map says "thin cloud here", the noise decides which bits of that are cloud and which are gaps.
//
// That is what this does, with the "cloudsDetail" picture (made beforehand: billows, wisps, and
// billows again, each evened out so every value covers the same share of it). For each pixel of cloud:
//
//   - the noise is read where the pixel is on the cloud layer, so it turns with the clouds and does not swim;
//   - cloud is worn away by the noise: the higher the noise, the thicker the cloud has to be to show, and what
//     shows keeps its own soft run from thin to thick. A cloud's middle stays as it was, its edge goes ragged,
//     and thin cloud becomes scattered scraps. (Cutting it instead, at a sharp edge, made flat plates.)
//   - what is left is made a little thicker, so a cloud map keeps about the cover it had;
//   - the ragged edges are lit as lumps, from how fast the cloud thickens across the screen, and are greyer.
//
// Nothing is drawn where the map has no cloud: the noise only ever takes away. And it is only used where it can be
// seen. Where the picture would be too small on screen to read (far shots, and towards the horizon), the cloud is
// the map's own, untouched, so a planet seen whole looks exactly as its artist made it.

import * as THREE from "three";

import { CLOUD_RELIEF_CALMED } from "./cloudLight";

export const CLOUD_DETAIL = {
    /** How many times the detail picture repeats along one planet radius, for its first reading and its second. */
    first: 3.5,
    second: 10,
    /** How much the noise wears away at most, as cloud thickness, 0..1: cloud thinner than this can be worn right through. 0 turns the detail off. */
    strength: 0.42,
    /** How far the wisps pull the second reading out of line, in planet radii: strands at a cloud's edge. */
    bend: 0.012,
    /** How much thicker what is left is made, to make up for what was worn off: this times `strength`, added to 1. */
    makeUp: 1.9,
    /**
     * How steeply the puffs are lit as lumps: the tilt of a puff's side whose thickness goes from nothing to full
     * across one screen pixel. Measured on the screen and not on the ground, so a puff is as rounded from any
     * distance, and never steeper than `steepest` (a slope: 1 is 45 degrees).
     */
    relief: 2.6,
    steepest: 0.9,
    /** How much of a cloud's height its billows take up: 0 is a flat top, towards 1 deep hollows between heaps. */
    heaps: 0.6,
    /** How much greyer a puff's thin edge is than its middle. */
    edgeGrey: 0.22,
    /**
     * The detail fades out as the picture gets small on screen: from this many of its pixels to a screen pixel, to
     * this many. Its largest billows are a sixth of the picture across, so they are still some screen pixels wide
     * at the far end of this. The second, finer reading fades out sooner, at a third of these.
     */
    fadeFrom: 16,
    fadeTo: 56,
    /**
     * How far the wisps pull the cloud map itself about, as a share of the way round the planet: a few of the
     * map's own pixels, so its edges are strands and curls and not the map's pixels made large.
     */
    pull: 0.0007,
    /** The cloud layer's depth, for the close shots: see FRAGMENT_BREAK. */
    slab: {
        /**
         * How tall the layer is, as a share of the radius its base is at (where the renderer puts the cloud sheet).
         * The cloud layer's mesh is made larger by this, so the ball drawn is the layer's top. On the home planet
         * this is about a fifth of the height of the planet's own mountains: low cloud, with the hills standing through it.
         */
        deep: 0.003,
        /** How many steps each look takes through it. */
        steps: 28,
        /** How high the thinnest cloud's top stands in the layer, 0..1. The thickest stands to the top. */
        low: 0.3,
        /** Cloud thinner than the first of these has no shape in the layer; from the second on it has all of its own. */
        haze: [0.08, 0.3] as const,
        /** The longest look through the layer that counts, in layer depths: a look along it is cut off at this. */
        longest: 3,
        /** How bright cloud is at the layer's base, against 1 at its top. */
        shade: 0.7,
        /**
         * Cloud shades itself: how strongly the cloud between a bit of cloud and the sun darkens it, and how bright
         * cloud in full shade still is (light gets round and through cloud, so never black).
         */
        self: 2.4,
        dark: 0.34,
        /** The layer has depth from the close shots out to the first of these (the eye's distance from the planet's centre, in planet radii), and is a plain sheet again by the second. */
        farFrom: 2.4,
        farTo: 3.4,
    },
};

interface Shader {
    uniforms: Record<string, THREE.IUniform>;
    vertexShader: string;
    fragmentShader: string;
}

function put(source: string, anchor: string, text: string): string {
    if (!source.includes(anchor)) throw new Error(`Cloud detail shader: expected to find "${anchor}". The installed three has changed.`);
    return source.replace(anchor, () => text);
}

const VERTEX_PARS = `
varying vec3 vCloudDetailAt;`;

// Where this point is on the cloud layer, before the layer's own lumps move it: a direction from the planet's centre.
const VERTEX_MAIN = `
vCloudDetailAt = normalize(position);`;

const FRAGMENT_PARS = `
uniform sampler2D uCloudDetail;
uniform vec4 uCloudDetailLook;
uniform vec4 uCloudDetailLight;
varying vec3 vCloudDetailAt;
float cloudDetailHeight = 1.0;
float cloudDetailK = 0.0;
float cloudDetailNoise = 0.5;
vec2 cloudDetailPull = vec2(0.0);
uniform vec3 uCloudEye;
uniform vec3 uCloudSun;
uniform vec4 uCloudSlab;
uniform sampler2D uCloudGround;
uniform vec4 uCloudGroundAt;
// Where on the cloud map a direction from the planet's centre falls, as three lays a map on a ball. Only ever used
// as the difference between two of these.
vec2 cloudSlabUv(vec3 d) {
    return vec2(atan(d.z, -d.x) * 0.15915494, 1.0 - acos(clamp(d.y, -1.0, 1.0)) * 0.31830989);
}
// The detail picture read on a ball without stretching or a seam: along each of the three axes, and mostly the one
// the point faces.
vec3 cloudDetailRead(vec3 at, float repeats) {
    vec3 facing = pow(abs(normalize(at)), vec3(8.0));
    facing /= facing.x + facing.y + facing.z;
    vec3 p = at * repeats;
    return texture2D(uCloudDetail, p.yz).rgb * facing.x + texture2D(uCloudDetail, p.zx).rgb * facing.y + texture2D(uCloudDetail, p.xy).rgb * facing.z;
}`;

// Before the cloud's map is read: the noise here, and how far it pulls the reading of the map.
const FRAGMENT_NOISE = `
{
    // How many of the detail picture's pixels fall on one screen pixel here, at one repeat to the radius: too
    // many, and it cannot be read.
    float cloudDetailSmall = length(fwidth(vCloudDetailAt)) * uCloudDetailLight.w;
    cloudDetailK = uCloudDetailLook.z * (1.0 - smoothstep(uCloudDetailLight.y, uCloudDetailLight.z, cloudDetailSmall * uCloudDetailLook.x));
    if (cloudDetailK > 0.002) {
        vec3 cloudDetailFirst = cloudDetailRead(vCloudDetailAt, uCloudDetailLook.x);
        vec3 cloudDetailBent = vCloudDetailAt + (cloudDetailFirst.gbr - 0.5) * uCloudDetailLook.w;
        vec3 cloudDetailSecond = cloudDetailRead(cloudDetailBent, uCloudDetailLook.y);
        float cloudDetailFine = 0.5 * (1.0 - smoothstep(uCloudDetailLight.y * 0.33, uCloudDetailLight.z * 0.33, cloudDetailSmall * uCloudDetailLook.y));
        // Two evened-out readings mixed crowd towards the middle; spread them back out by as much.
        cloudDetailNoise = smoothstep(0.32 * cloudDetailFine, 1.0 - 0.32 * cloudDetailFine, mix(cloudDetailFirst.r, cloudDetailSecond.b, cloudDetailFine));
        cloudDetailPull = (vec2(cloudDetailFirst.g, cloudDetailSecond.g) - 0.5) * vec2(1.0, 2.0) * UCLOUD_DETAIL_PULL * cloudDetailK / uCloudDetailLook.z;
    }
}`;

// After the cloud's own colour and thickness have been read from its map: the cloud worn by the noise, and seen
// as a layer with depth.
//
// A cloud layer drawn as one sheet is fine looked down on and wrong looked along: towards the horizon the sheet is
// seen nearly edge on, every cloud on it is squashed to a streak, and the gaps between clouds close up into a
// smear. Real cloud has height, and looked along it shows its sides, stands in front of what is behind it, and
// thickens with the length of the look through it. So each pixel's line of sight is walked down through a layer
// of real depth: at each step the cloud map says how much cloud is over that spot, and so how high its top stands
// (thick cloud is tall, thin cloud low, all of it on one flat base). What comes out is how much of the look is
// blocked, and how high up in the cloud, on average, it was blocked.
//
// Where the layer is matters. The renderer's cloud sheet lies nearly on the ground: on the home planet a
// thousandth of a radius over the lake and under most of the land. A layer hung under that sheet is underground,
// and showed as white paint lying on the lake. So the layer stands up from where the sheet was: its base is the
// sheet's old height, the ball that is drawn is its top (the mesh is made larger by the layer's depth), and the
// walk stops where it meets the ground.
//
// Looked straight down on, a cloud lets through just what the map says, so from above nothing changes.
const FRAGMENT_BREAK = `
{
#ifdef USE_MAP
    float cloudSlabOn = uCloudSlab.w;
    if (cloudDetailK > 0.002 || cloudSlabOn > 0.002) {
        // The map's thickness, read a little coarsely where the detail is at work. A cloud map is stored squeezed,
        // and its faintest values come out in small square blocks, which would show at every edge.
        float cloudDetailNear = cloudDetailK / max(uCloudDetailLook.z, 0.0001);
        float cloudDetailThick = mix(sampledDiffuseColor.a, textureLod(map, vMapUv + cloudDetailPull, 2.0).a, max(cloudDetailNear, cloudSlabOn)) * opacity;
        // Worn away by the noise, not cut by it: where the noise is high the cloud has to be thicker to show at all,
        // and what does show keeps its own soft run from thin to thick. So a cloud's middle is as it was, its edge
        // is ragged, and thin cloud is scattered scraps. Then made up for what was worn off, so a cloud map keeps
        // about the cover it had.
        float cloudDetailWear = cloudDetailNoise * cloudDetailK;
        float cloudDetailGain = 1.0 + cloudDetailK * uCloudDetailLight.x;
        float cloudDetailLeft = clamp((cloudDetailThick - cloudDetailWear) / (1.0 - cloudDetailWear), 0.0, 1.0);
        float cloudDetailCover = min(1.0, cloudDetailLeft * cloudDetailGain);
        float cloudSlabHigh = 1.0;
        float cloudSlabSunlit = 1.0;

        // The look from the eye through this point of the sheet, in the layer's own space (a ball of radius 1).
        vec3 cloudSlabFrom = vCloudDetailAt;
        vec3 cloudSlabAlong = normalize(cloudSlabFrom - uCloudEye);
        float cloudSlabInto = dot(cloudSlabFrom, cloudSlabAlong);
        if (cloudSlabOn > 0.002 && cloudSlabInto < 0.0) {
            float cloudSlabDeep = uCloudSlab.x;
            float cloudSlabBase = 1.0 - cloudSlabDeep;
            // How far the look runs inside the layer: down to its base, or, looking along it, back out of its top.
            float cloudSlabHit = cloudSlabInto * cloudSlabInto - (1.0 - cloudSlabBase * cloudSlabBase);
            float cloudSlabReach = cloudSlabHit > 0.0 ? -cloudSlabInto - sqrt(cloudSlabHit) : -2.0 * cloudSlabInto;
            float cloudSlabStep = cloudSlabReach / float(UCLOUD_SLAB_STEPS);
            // A look along the layer is many times longer than one down through it. Each step counts for its own
            // length up to a limit: a cloud bank is so wide and no wider, and past that a longer look adds nothing.
            float cloudSlabCounts = min(cloudSlabStep / cloudSlabDeep, UCLOUD_SLAB_LONGEST / float(UCLOUD_SLAB_STEPS));
            // The map is read more coarsely the longer the steps, so a long look takes in all the cloud along it
            // and not a few chance spots.
            float cloudSlabPixel = log2(max(1.0, uCloudSlab.y * max(length(dFdx(vMapUv)), length(dFdy(vMapUv)))));
            float cloudSlabCoarse = min(max(cloudSlabPixel + 1.0, log2(max(1.0, cloudSlabStep * 0.15915494 * uCloudSlab.y))), cloudSlabPixel + 3.0);
            vec2 cloudSlabHere = cloudSlabUv(cloudSlabFrom);
            // Each pixel starts its steps at a different depth, so the steps do not show as bands.
            float cloudSlabStart = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            float cloudSlabThrough = 1.0;
            float cloudSlabHeights = 0.0;
            float cloudSlabLit = 0.0;
            for (int cloudSlabI = 0; cloudSlabI < UCLOUD_SLAB_STEPS; cloudSlabI++) {
                vec3 cloudSlabAt = cloudSlabFrom + cloudSlabAlong * (cloudSlabStep * (float(cloudSlabI) + cloudSlabStart));
                float cloudSlabOut = length(cloudSlabAt);
                float cloudSlabUp = (cloudSlabOut - cloudSlabBase) / cloudSlabDeep;
                vec2 cloudSlabAside = cloudSlabUv(cloudSlabAt / cloudSlabOut) - cloudSlabHere;
                cloudSlabAside.x = fract(cloudSlabAside.x + 0.5) - 0.5;
                // The ground under this step, from the planet's own height map (which the clouds drift over). A
                // look that has gone into a hillside has ended there, and cloud stands on the ground, not in it.
                float cloudSlabFloor = cloudSlabBase;
                if (uCloudGroundAt.w > 0.5) {
                    float cloudSlabGround = uCloudGroundAt.x + uCloudGroundAt.y * textureLod(uCloudGround, vMapUv + cloudSlabAside + vec2(uCloudGroundAt.z, 0.0), cloudSlabPixel + 2.0).r;
                    if (cloudSlabOut < cloudSlabGround) break;
                    cloudSlabFloor = max(cloudSlabBase, cloudSlabGround);
                }
                float cloudSlabMap = textureLod(map, vMapUv + cloudDetailPull + cloudSlabAside, cloudSlabCoarse).a * opacity;
                float cloudSlabCover = min(1.0, clamp((cloudSlabMap - cloudDetailWear) / (1.0 - cloudDetailWear), 0.0, 1.0) * cloudDetailGain);
                // The map's faintest haze is not cloud with a shape: left out here, or a long look through it adds
                // up to a white wall along the horizon.
                cloudSlabCover *= smoothstep(UCLOUD_SLAB_HAZE, cloudSlabCover);
                // Thick cloud stands tall, thin cloud low. Inside it, it blocks the look by so much that straight
                // down through all of it blocks just what the map says.
                float cloudSlabTop = mix(UCLOUD_SLAB_LOW, 1.0, cloudSlabCover);
                float cloudSlabInside = smoothstep(0.0, 0.12, cloudSlabTop - cloudSlabUp) * smoothstep(0.0, 0.18, (cloudSlabOut - cloudSlabFloor) / cloudSlabDeep);
                float cloudSlabBlocks = -log(1.0 - 0.97 * cloudSlabCover) / cloudSlabTop;
                float cloudSlabAfter = cloudSlabThrough * exp(-cloudSlabBlocks * cloudSlabInside * cloudSlabCounts);
                float cloudSlabGives = cloudSlabThrough - cloudSlabAfter;
                cloudSlabHeights += cloudSlabGives * cloudSlabUp;
                if (cloudSlabGives > 0.003) {
                    // How much cloud stands between this bit of cloud and the sun: looked for a little way and a
                    // longer way towards the sun. The side of a heap away from the sun, and its underside, have
                    // the rest of the heap in the way.
                    float cloudSlabInWay = 0.0;
                    for (int cloudSlabJ = 0; cloudSlabJ < 2; cloudSlabJ++) {
                        vec3 cloudSlabSunward = cloudSlabAt + uCloudSun * (cloudSlabDeep * (cloudSlabJ == 0 ? 0.35 : 1.0));
                        float cloudSlabSunOut = length(cloudSlabSunward);
                        float cloudSlabSunUp = (cloudSlabSunOut - cloudSlabBase) / cloudSlabDeep;
                        if (cloudSlabSunUp < 1.0) {
                            vec2 cloudSlabSunAside = cloudSlabUv(cloudSlabSunward / cloudSlabSunOut) - cloudSlabHere;
                            cloudSlabSunAside.x = fract(cloudSlabSunAside.x + 0.5) - 0.5;
                            float cloudSlabSunMap = textureLod(map, vMapUv + cloudDetailPull + cloudSlabSunAside, cloudSlabCoarse).a * opacity;
                            float cloudSlabSunCover = min(1.0, clamp((cloudSlabSunMap - cloudDetailWear) / (1.0 - cloudDetailWear), 0.0, 1.0) * cloudDetailGain);
                            cloudSlabSunCover *= smoothstep(UCLOUD_SLAB_HAZE, cloudSlabSunCover);
                            float cloudSlabSunTop = mix(UCLOUD_SLAB_LOW, 1.0, cloudSlabSunCover);
                            cloudSlabInWay += (-log(1.0 - 0.97 * cloudSlabSunCover) / cloudSlabSunTop) * smoothstep(0.0, 0.12, cloudSlabSunTop - cloudSlabSunUp) * (cloudSlabJ == 0 ? 0.6 : 0.8);
                        }
                    }
                    cloudSlabLit += cloudSlabGives * exp(-cloudSlabInWay * UCLOUD_SLAB_SELF);
                } else {
                    cloudSlabLit += cloudSlabGives;
                }
                cloudSlabThrough = cloudSlabAfter;
                if (cloudSlabThrough < 0.02) break;
            }
            float cloudSlabBlocked = 1.0 - cloudSlabThrough;
            cloudSlabHigh = mix(1.0, cloudSlabBlocked > 0.001 ? clamp(cloudSlabHeights / cloudSlabBlocked, 0.0, 1.0) : 1.0, cloudSlabOn);
            cloudSlabSunlit = mix(1.0, cloudSlabBlocked > 0.001 ? clamp(cloudSlabLit / cloudSlabBlocked, 0.0, 1.0) : 1.0, cloudSlabOn);
            cloudDetailCover = mix(cloudDetailCover, cloudSlabBlocked, cloudSlabOn);
        } else if (cloudSlabOn > 0.002) {
            // The far side of the ball, seen from inside past the planet's edge. A look that skims the layer has
            // already been walked right through it from where it came in on the near side; drawn again here, at the
            // height of the layer's top, it was a second band of cloud standing over the horizon, which read as
            // air that was too deep.
            cloudDetailCover *= 1.0 - cloudSlabOn;
        }
        diffuseColor.a = cloudDetailCover;
        // How high the cloud's top stands at this pixel, for lighting it as lumps: nothing at a ragged edge, and
        // inside the cloud heaped as the noise is, so a cloud's top is billows with a sunny and a shaded side and
        // not one flat white.
        cloudDetailHeight = smoothstep(0.0, 0.3, cloudDetailLeft) * mix(1.0, 1.0 - UCLOUD_DETAIL_HEAPS * cloudDetailNoise, cloudDetailNear);
        // Greyer at ragged edges, and greyer low down in the cloud than at its top.
        // And darker where the cloud itself is between it and the sun.
        diffuseColor.rgb *= mix(1.0 - UCLOUD_DETAIL_GREY * cloudDetailNear, 1.0, cloudDetailHeight) * mix(UCLOUD_SLAB_SHADE, 1.0, cloudSlabHigh) * mix(UCLOUD_SLAB_DARK, 1.0, cloudSlabSunlit);
    }
#endif
}`;
// After the cloud's surface direction is known: the puffs are lumps, lit as such.
const FRAGMENT_LUMPS = `
{
    vec3 cloudDetailX = dFdx(-vViewPosition), cloudDetailY = dFdy(-vViewPosition);
    vec3 cloudDetailR1 = cross(cloudDetailY, normal), cloudDetailR2 = cross(normal, cloudDetailX);
    float cloudDetailDet = dot(cloudDetailX, cloudDetailR1);
    float cloudDetailFlat = abs(cloudDetailDet);
    // The height is taken as so many screen pixels tall, so the tilt does not depend on how far off the cloud is.
    vec3 cloudDetailSlope = sign(cloudDetailDet) * (dFdx(cloudDetailHeight) * cloudDetailR1 + dFdy(cloudDetailHeight) * cloudDetailR2) * sqrt(cloudDetailFlat) * uCloudDetailRelief.x;
    // And is bounded: a puff's hard edge is a jump in height, which unbounded turns the surface right over and
    // shows as dark squares two pixels across.
    float cloudDetailTilt = length(cloudDetailSlope);
    cloudDetailSlope *= min(1.0, uCloudDetailRelief.y * cloudDetailFlat / max(cloudDetailTilt, 1e-30));
    if (cloudDetailFlat > 0.0) normal = normalize(cloudDetailFlat * normal - cloudDetailSlope);
}`;

export interface CloudDetailHandles {
    /** x and y: repeats of the first and second readings; z: strength now; w: bend. Set z each frame. */
    look: THREE.IUniform<THREE.Vector4>;
    /** Where the eye is, in the cloud layer's own space. Set each frame. */
    eye: THREE.IUniform<THREE.Vector3>;
    /** The way to the sun, in the cloud layer's own space, of length 1. Set each frame. */
    sun: THREE.IUniform<THREE.Vector3>;
    /** x: the layer's depth; y: the cloud map's width in pixels; w: how much the layer has depth now, 0..1. Set w each frame. */
    slab: THREE.IUniform<THREE.Vector4>;
    /** z: how far round the clouds have drifted over the ground, as a share of a turn. Set z each frame. */
    ground: THREE.IUniform<THREE.Vector4>;
}

/** The ground under a cloud layer, for the layer's depth to stop at: all in the layer's own space, where its top is at radius 1. */
export interface CloudGround {
    /** The planet's height map. */
    heights: THREE.Texture;
    /** The radius of the lowest ground, and how far above it the highest stands. */
    bottom: number;
    relief: number;
}

/** How many times larger than the renderer's cloud sheet a layer with depth is drawn: its top, not its base. */
export const CLOUD_LAYER_TOP = 1 + CLOUD_DETAIL.slab.deep;

/**
 * Set a cloud layer's height while it is on show: `deep` is its height as a share of the radius of its base, and
 * `base` that radius, `bottom` the radius of the lowest ground and `relief` how far the highest stands above it,
 * all in the planet's own units. Returns the radius to draw the layer's ball at.
 */
export function setCloudHeight(handles: CloudDetailHandles, deep: number, base: number, bottom: number, relief: number): number {
    const top = base * (1 + deep);
    handles.slab.value.x = deep / (1 + deep);
    handles.ground.value.x = bottom / top;
    handles.ground.value.y = relief / top;
    return top;
}

/** How much the cloud layer has depth with the eye `distance` planet radii from the planet's centre: all of it close, none far. */
export function cloudDepthAt(distance: number): number {
    return 1 - THREE.MathUtils.smoothstep(distance, CLOUD_DETAIL.slab.farFrom, CLOUD_DETAIL.slab.farTo);
}

/**
 * Break a cloud layer's map up with the detail picture. Call from the cloud material's onBeforeCompile, after its
 * other patches. `detail` must repeat both ways; `cloudMap` is the layer's own cloud map, and the layer must be a plain
 * ball of radius 1 in its own space, with no lumps of its own. The handles are for update(): see CloudDetailHandles.
 */
export function patchCloudDetail(shader: Shader, detail: THREE.Texture, cloudMap: THREE.Texture | null = null, under: CloudGround | null = null): CloudDetailHandles {
    const width = Number((detail.image as { width?: number } | null | undefined)?.width) || 1024;
    const mapWidth = Number((cloudMap?.image as { width?: number } | null | undefined)?.width) || 4096;
    const look = { value: new THREE.Vector4(CLOUD_DETAIL.first, CLOUD_DETAIL.second, CLOUD_DETAIL.strength, CLOUD_DETAIL.bend) };
    const eye = { value: new THREE.Vector3(0, 0, 10) };
    const sun = { value: new THREE.Vector3(0, 1, 0) };
    // In the layer's own space its top is at radius 1 and its base where the sheet was, so its depth is a little
    // under the share it is given as.
    const slab = { value: new THREE.Vector4(1 - 1 / CLOUD_LAYER_TOP, mapWidth, 0, 0) };
    const ground = { value: new THREE.Vector4(under?.bottom ?? 0, under?.relief ?? 0, 0, under ? 1 : 0) };

    Object.assign(shader.uniforms, {
        uCloudDetail: { value: detail },
        uCloudDetailLook: look,
        uCloudDetailLight: { value: new THREE.Vector4(CLOUD_DETAIL.makeUp, CLOUD_DETAIL.fadeFrom, CLOUD_DETAIL.fadeTo, width) },
        uCloudDetailRelief: { value: new THREE.Vector2(CLOUD_DETAIL.relief, CLOUD_DETAIL.steepest) },
        uCloudEye: eye,
        uCloudSun: sun,
        uCloudSlab: slab,
        uCloudGround: { value: under?.heights ?? null },
        uCloudGroundAt: ground,
    });
    shader.vertexShader = put(shader.vertexShader, "#include <common>", `#include <common>${VERTEX_PARS}`);
    shader.vertexShader = put(shader.vertexShader, "#include <begin_vertex>", `#include <begin_vertex>${VERTEX_MAIN}`);
    let fragment = put(shader.fragmentShader, "#include <common>", `#include <common>${FRAGMENT_PARS}\nuniform vec2 uCloudDetailRelief;`);
    // three's own piece that reads the cloud's map, reading it a little aside of where it would.
    const map = put(THREE.ShaderChunk.map_fragment, "texture2D( map, vMapUv )", "texture2D( map, vMapUv + cloudDetailPull )");
    fragment = put(
        fragment,
        "#include <map_fragment>",
        `${FRAGMENT_NOISE.replace("UCLOUD_DETAIL_PULL", CLOUD_DETAIL.pull.toFixed(5))}\n${map}${FRAGMENT_BREAK.replace("UCLOUD_DETAIL_GREY", CLOUD_DETAIL.edgeGrey.toFixed(3))
            .replace("UCLOUD_DETAIL_HEAPS", CLOUD_DETAIL.heaps.toFixed(3))
            .replaceAll("UCLOUD_SLAB_STEPS", String(Math.round(CLOUD_DETAIL.slab.steps)))
            .replaceAll("UCLOUD_SLAB_LOW", CLOUD_DETAIL.slab.low.toFixed(3))
            .replaceAll("UCLOUD_SLAB_HAZE", `${CLOUD_DETAIL.slab.haze[0].toFixed(3)}, ${CLOUD_DETAIL.slab.haze[1].toFixed(3)}`)
            .replaceAll("UCLOUD_SLAB_LONGEST", CLOUD_DETAIL.slab.longest.toFixed(2))
            .replace("UCLOUD_SLAB_SHADE", CLOUD_DETAIL.slab.shade.toFixed(3))
            .replace("UCLOUD_SLAB_SELF", CLOUD_DETAIL.slab.self.toFixed(3))
            .replace("UCLOUD_SLAB_DARK", CLOUD_DETAIL.slab.dark.toFixed(3))}`
    );
    // The puffs' own lumps go on last: after the relief map's, and after those have been calmed in thin cloud,
    // which is just where the puffs are.
    const after = fragment.includes(CLOUD_RELIEF_CALMED) ? CLOUD_RELIEF_CALMED : "#include <normal_fragment_maps>";
    fragment = put(fragment, after, `${after}${FRAGMENT_LUMPS}`);
    shader.fragmentShader = fragment;
    return { look, eye, sun, slab, ground };
}

// The shadows the clouds cast on the ground, made to match the clouds as they are now drawn.
//
// The planet's surface darkens the ground under cloud by reading the cloud map straight above each bit of ground.
// With the detail at work that is a shadow of the map and not of the cloud: the cloud has been worn into scraps
// with gaps, and its shadow is still the map's one soft smear. And a cloud layer with height does not throw its
// shadow straight down: the shadow lies away from the sun, by more the lower the sun.
//
// So the ground reads the cloud where the sun's ray to it comes through the middle of the cloud layer, and wears
// what it reads by the same noise, read at the same place on the cloud layer, as the cloud itself was worn by.
const SHADOW_VERTEX_PARS = `
varying vec3 vCloudShadowAt;`;

const SHADOW_VERTEX_MAIN = `
vCloudShadowAt = normalize(position);`;

const SHADOW_FRAGMENT_PARS = `
uniform sampler2D uCloudShadowDetail;
uniform vec4 uCloudShadowLook;
uniform vec4 uCloudShadowLight;
uniform vec4 uCloudShadowSun;
uniform float uCloudShadowTurn;
varying vec3 vCloudShadowAt;
vec2 cloudShadowUv(vec3 d) {
    return vec2(atan(d.z, -d.x) * 0.15915494, 1.0 - acos(clamp(d.y, -1.0, 1.0)) * 0.31830989);
}
vec3 cloudShadowRead(vec3 at, float repeats) {
    vec3 facing = pow(abs(normalize(at)), vec3(8.0));
    facing /= facing.x + facing.y + facing.z;
    vec3 p = at * repeats;
    return texture2D(uCloudShadowDetail, p.yz).rgb * facing.x + texture2D(uCloudShadowDetail, p.zx).rgb * facing.y + texture2D(uCloudShadowDetail, p.xy).rgb * facing.z;
}`;

// The renderer's own two lines that read the cloud over a bit of ground and make its shadow of it.
const SHADOW_READ = "vec4 cloudTex = texture2D(tClouds, shadowUv);";
const SHADOW_MAKE = "float boostedCloud = min(cloudTex.r * cloudTex.a * uShadowBoost, 1.0);";

const SHADOW_FRAGMENT = `
            vec3 cloudShadowHere = normalize(vCloudShadowAt);
            // Up the sun's ray from this bit of ground to the middle of the cloud layer.
            vec3 cloudShadowUp = normalize(cloudShadowHere + uCloudShadowSun.xyz * (uCloudShadowSun.w / max(dot(cloudShadowHere, uCloudShadowSun.xyz), 0.2)));
            vec2 cloudShadowAside = cloudShadowUv(cloudShadowUp) - cloudShadowUv(cloudShadowHere);
            cloudShadowAside.x = fract(cloudShadowAside.x + 0.5) - 0.5;
            float cloudShadowCover = 0.0;
            float cloudShadowK = uCloudShadowLook.z * (1.0 - smoothstep(uCloudShadowLight.y, uCloudShadowLight.z, length(fwidth(vCloudShadowAt)) * uCloudShadowLight.w * uCloudShadowLook.x));
            if (cloudShadowK > 0.002) {
                // That place in the cloud layer's own space, which has turned over the ground by so much.
                float cloudShadowC = cos(uCloudShadowTurn), cloudShadowS = sin(uCloudShadowTurn);
                vec3 cloudShadowAt = vec3(cloudShadowC * cloudShadowUp.x - cloudShadowS * cloudShadowUp.z, cloudShadowUp.y, cloudShadowS * cloudShadowUp.x + cloudShadowC * cloudShadowUp.z);
                float cloudShadowSmall = length(fwidth(vCloudShadowAt)) * uCloudShadowLight.w;
                vec3 cloudShadowFirst = cloudShadowRead(cloudShadowAt, uCloudShadowLook.x);
                vec3 cloudShadowSecond = cloudShadowRead(cloudShadowAt + (cloudShadowFirst.gbr - 0.5) * uCloudShadowLook.w, uCloudShadowLook.y);
                float cloudShadowFine = 0.5 * (1.0 - smoothstep(uCloudShadowLight.y * 0.33, uCloudShadowLight.z * 0.33, cloudShadowSmall * uCloudShadowLook.y));
                float cloudShadowNoise = smoothstep(0.32 * cloudShadowFine, 1.0 - 0.32 * cloudShadowFine, mix(cloudShadowFirst.r, cloudShadowSecond.b, cloudShadowFine));
                vec2 cloudShadowPull = (vec2(cloudShadowFirst.g, cloudShadowSecond.g) - 0.5) * vec2(1.0, 2.0) * UCLOUD_DETAIL_PULL * cloudShadowK / uCloudShadowLook.z;
                vec4 cloudShadowMap = textureLod(tClouds, shadowUv + cloudShadowAside + cloudShadowPull, 2.0);
                float cloudShadowWear = cloudShadowNoise * cloudShadowK;
                cloudShadowCover = min(1.0, clamp((cloudShadowMap.r * cloudShadowMap.a - cloudShadowWear) / (1.0 - cloudShadowWear), 0.0, 1.0) * (1.0 + cloudShadowK * uCloudShadowLight.x));
            } else {
                vec4 cloudShadowMap = texture2D(tClouds, shadowUv + cloudShadowAside);
                cloudShadowCover = cloudShadowMap.r * cloudShadowMap.a;
            }
            float boostedCloud = min(cloudShadowCover * uShadowBoost, 1.0);`;

export interface CloudShadowHandles {
    /** z: the detail's strength now. Set each frame, as the cloud layer's own is. */
    look: THREE.IUniform<THREE.Vector4>;
    /** xyz: the way to the sun, in the planet's own space; w: the height of the middle of the cloud layer over the ground, as a share of the radius. Set each frame. */
    sun: THREE.IUniform<THREE.Vector4>;
    /** How far the cloud layer has turned over the ground, in radians. Set each frame. */
    turn: THREE.IUniform<number>;
}

/**
 * Make the planet's surface cast the shadows of its clouds as the detail draws them. Call from the surface
 * material's onBeforeCompile, after the renderer's own patch. The handles are for update().
 */
export function patchCloudShadow(shader: Shader, detail: THREE.Texture): CloudShadowHandles {
    const width = Number((detail.image as { width?: number } | null | undefined)?.width) || 1024;
    const look = { value: new THREE.Vector4(CLOUD_DETAIL.first, CLOUD_DETAIL.second, CLOUD_DETAIL.strength, CLOUD_DETAIL.bend) };
    const sun = { value: new THREE.Vector4(0, 1, 0, CLOUD_DETAIL.slab.deep / 2) };
    const turn = { value: 0 };
    Object.assign(shader.uniforms, {
        uCloudShadowDetail: { value: detail },
        uCloudShadowLook: look,
        uCloudShadowLight: { value: new THREE.Vector4(CLOUD_DETAIL.makeUp, CLOUD_DETAIL.fadeFrom, CLOUD_DETAIL.fadeTo, width) },
        uCloudShadowSun: sun,
        uCloudShadowTurn: turn,
    });
    shader.vertexShader = put(shader.vertexShader, "#include <common>", `#include <common>${SHADOW_VERTEX_PARS}`);
    shader.vertexShader = put(shader.vertexShader, "#include <begin_vertex>", `#include <begin_vertex>${SHADOW_VERTEX_MAIN}`);
    let fragment = put(shader.fragmentShader, "#include <common>", `#include <common>${SHADOW_FRAGMENT_PARS}`);
    fragment = put(fragment, SHADOW_READ, "");
    fragment = put(fragment, SHADOW_MAKE, SHADOW_FRAGMENT.replace("UCLOUD_DETAIL_PULL", CLOUD_DETAIL.pull.toFixed(5)));
    shader.fragmentShader = fragment;
    return { look, sun, turn };
}
