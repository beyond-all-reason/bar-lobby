// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The stage's own shaders: the faster-than-light mosaic and its chains, the smoke wisps, the bend applied to the
// finished picture, the vignette over it, and the stars with the glow of their band.

import { BELL_FIT, HAZE_REACH } from "./stars";

/** Seconds a cell's flash lasts on average; each cell's is 0.8 to 1.2 times this. */
export const MOSAIC_MOMENT = 0.3;
/** After the opening sweep, time is cut into turns this long, in each of which a cell may flash once. */
export const MOSAIC_TURN = 0.8;
/** Chains: walls per chain, turn length, seconds per wall as light runs along, fade, half width (radians of sky), and the quiet start. */
export const CHAIN_WALLS_FEWEST = 6;
export const CHAIN_WALLS_MOST = 14;
export const CHAIN_TURN = 1;
export const CHAIN_STEP = 0.015;
export const CHAIN_FADE = 0.35;
export const CHAIN_HALF_WIDTH = 0.0013;
export const CHAIN_AFTER = 0.6;

// The mosaic's cells. Each vertex carries its cell's star direction (aStar), its own numbers (aCell: delay, length
// of its flash, brightness, random seed) and how near the wall it is (aRim: 0 at the star, 1 at the wall). A sweep
// spreads from uAhead at uSpeed radians a second from uAge 0; afterwards each cell may flash at random (uChance a
// turn). Cells not flashing are moved off screen.
export const MOSAIC_VERTEX = `
attribute vec3 aStar;
attribute vec4 aCell;
attribute float aRim;
uniform vec3 uAhead;
uniform float uAge;
uniform float uSpeed;
uniform float uChance;
varying float vLight;
varying float vRim;
void main() {
    float off = acos(clamp(dot(aStar, uAhead), -1.0, 1.0));
    float since = uAge - off / uSpeed - aCell.x;
    float turn = floor(since / ${MOSAIC_TURN.toFixed(3)});
    float begin = 0.0;
    bool lit = since >= 0.0;
    if (turn >= 1.0) {
        vec2 roll = fract(sin(vec2(aCell.w * 12.9898 + turn * 78.233, aCell.w * 39.3468 + turn * 11.135)) * 43758.5453);
        lit = roll.x < uChance;
        begin = roll.y * ${(MOSAIC_TURN - 1.2 * MOSAIC_MOMENT).toFixed(3)};
    }
    float through = lit ? (since - turn * ${MOSAIC_TURN.toFixed(3)} - begin) / (${MOSAIC_MOMENT.toFixed(3)} * aCell.y) : 2.0;
    float moment = (through >= 0.0 && through < 1.0) ? smoothstep(0.0, 0.08, through) * (1.0 - smoothstep(0.25, 1.0, through)) : 0.0;
    vLight = moment * (turn >= 1.0 ? 0.5 + 0.5 * aCell.z : aCell.z);
    vRim = aRim;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    if (moment <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const MOSAIC_FRAGMENT = `
uniform vec3 uColor;
uniform float uLevel;
uniform float uGain;
uniform float uSoft;
varying float vLight;
varying float vRim;
void main() {
    float rim = mix(1.0, vRim * vRim * vRim, uSoft);
    gl_FragColor = vec4(uColor * (vLight * rim * uLevel * uGain), 1.0);
    #include <colorspace_fragment>
}`;

// A chain is a ribbon along a run of cell walls. aChain: random seed, how many walls along this vertex is, and
// brightness; aSide: -1 or 1 across the ribbon. When struck, light runs along it and fades behind itself.
export const CHAIN_VERTEX = `
attribute vec3 aChain;
attribute float aSide;
uniform float uAge;
uniform float uChance;
varying float vLight;
varying float vSide;
void main() {
    float clock = uAge + aChain.x * ${CHAIN_TURN.toFixed(3)};
    float turn = floor(clock / ${CHAIN_TURN.toFixed(3)});
    vec2 roll = fract(sin(vec2(aChain.x * 12.9898 + turn * 78.233, aChain.x * 39.3468 + turn * 11.135)) * 43758.5453);
    float struck = clock - turn * ${CHAIN_TURN.toFixed(3)} - roll.y * ${(CHAIN_TURN - CHAIN_WALLS_MOST * CHAIN_STEP - CHAIN_FADE).toFixed(3)};
    bool lit = roll.x < uChance && struck >= 0.0 && uAge - struck > ${CHAIN_AFTER.toFixed(3)};
    float through = (struck - aChain.y * ${CHAIN_STEP.toFixed(3)}) / ${CHAIN_FADE.toFixed(3)};
    float glow = (through >= 0.0 && through < 1.0) ? (1.0 - through) * (1.0 - through) : 0.0;
    vLight = glow * aChain.z;
    vSide = aSide;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    if (!lit) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const CHAIN_FRAGMENT = `
uniform vec3 uColor;
uniform float uLevel;
varying float vLight;
varying float vSide;
void main() {
    float middle = 1.0 - vSide * vSide;
    gl_FragColor = vec4(uColor * (vLight * middle * middle * uLevel), 1.0);
    #include <colorspace_fragment>
}`;

// Smoke wisps, drawn on a ball round the camera. Each pixel's direction is taken relative to the line of travel;
// the space round that line is cut into cells, some holding one pointed sliver lying along the flow and filled with a
// piece of the smoke texture (or flat without one). The region straight ahead and behind is left clear.
export const WISP_VERTEX = `
varying vec3 vDir;
void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const WISP_FRAGMENT = `
uniform vec3 uTravel;
uniform vec3 uSide;
uniform vec3 uUp;
uniform vec3 uSmoke;
uniform vec3 uSpark;
uniform float uTime;
uniform float uSmokeLevel;
uniform float uSparkLevel;
uniform sampler2D uSmokeTex;
uniform float uHasTex;
uniform float uEdge;
uniform float uThick;
uniform float uLodBias;
varying vec3 vDir;

float hash(vec3 p) {
    return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

// One layer: cells round the line of travel (around), cell length along the flow (span), distance streamed (flow),
// share of cells with a wisp (share), half thickness (width), layer seed, and texture detail level (lod).
float wisps(float cosT, float sinT, float turn, float around, float span, float flow, float share, float width, float seed, float lod) {
    float u = turn * around;
    float cu = floor(u);
    float fu = u - cu;
    float id = cu - around * floor(cu / around);
    float v = (cosT / max(sinT, 0.001) - flow) / span + hash(vec3(id, seed, 3.3));
    float cv = floor(v);
    float fv = v - cv;
    if (hash(vec3(id + seed, cv, 7.3)) > share) return 0.0;
    float place = 0.3 + 0.4 * hash(vec3(id, cv + seed, 1.1));
    float sway = 0.06 * (hash(vec3(id + 3.7, cv, seed)) - 0.5);
    float start = 0.4 * hash(vec3(id + 5.1, cv, seed));
    float reach = 0.35 + 0.25 * hash(vec3(id + 8.3, cv, seed));
    float along = (fv - start) / reach;
    if (along <= 0.0 || along >= 1.0) return 0.0;
    float halfWidth = width * uThick * (0.6 + 0.8 * hash(vec3(id + 1.9, cv + 4.4, seed))) * pow(sin(3.1416 * along), 0.7);
    float across = (fu - (place + sway * sin(along * 3.1416))) / max(halfWidth, 0.000001);
    if (abs(across) >= 1.0) return 0.0;
    float side = 1.0 - smoothstep(1.0 - uEdge, 1.0, abs(across));
    float tip = 0.06 + 0.3 * uEdge;
    float ends = smoothstep(0.0, tip, along) * (1.0 - smoothstep(1.0 - tip, 1.0, along));
    float inside = 0.6;
    if (uHasTex > 0.5) {
        float flip = hash(vec3(id + 6.6, cv, seed)) < 0.5 ? -1.0 : 1.0;
        vec2 piece = vec2(hash(vec3(id, cv, seed + 11.0)) + flip * along * 0.3, hash(vec3(id + 7.0, cv, seed)) + across * 0.012);
        inside = min(1.0, 0.1 + 3.4 * textureLod(uSmokeTex, piece, max(0.0, lod + uLodBias)).r);
    }
    return side * ends * inside;
}

void main() {
    vec3 dir = normalize(vDir);
    float cosT = dot(dir, uTravel);
    vec3 off = dir - cosT * uTravel;
    float sinT = length(off);
    float clear = smoothstep(0.25, 0.62, sinT);
    if (clear <= 0.0) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
    }
    float turn = atan(dot(off, uUp), dot(off, uSide)) / 6.2831853 + 0.5;
    float smoke = 0.0;
    float spark = 0.0;
    if (uSmokeLevel > 0.001) {
        smoke += 1.0 * wisps(cosT, sinT, turn, 46.0, 0.5, uTime * 3.0, 0.2, 0.07, 0.0, 0.5);
        smoke += 0.8 * wisps(cosT, sinT, turn, 70.0, 0.34, uTime * 1.6, 0.18, 0.07, 13.0, 1.1);
        smoke += 0.6 * wisps(cosT, sinT, turn, 104.0, 0.22, uTime * 1.0, 0.18, 0.07, 41.0, 1.7);
    }
    if (uSparkLevel > 0.001) {
        spark += wisps(cosT, sinT, turn, 60.0, 0.3, uTime * 4.0, 0.05, 0.05, 77.0, 1.0);
    }
    gl_FragColor = vec4((uSmoke * smoke * uSmokeLevel + uSpark * spark * uSparkLevel) * clear, 1.0);
    #include <colorspace_fragment>
}`;

// The bend of the finished picture in faster-than-light, centred on the point of travel: stretch outwards, smear
// along radial lines, split the colours, shimmer, ripple as if through streaming smoke, then recolour the light in
// the style's two colours (tint) with flickering highlight patches (flash). It only moves and recolours what is
// already in the picture.
export const BEND_VERTEX = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export const BEND_FRAGMENT = `
uniform sampler2D tScene;
uniform sampler2D uSmokeTex;
uniform float uHasTex;
uniform float uStretch;
uniform float uSmear;
uniform float uSplit;
uniform float uShimmer;
uniform float uRipple;
uniform float uTint;
uniform float uFlash;
uniform vec3 uTintMain;
uniform vec3 uTintBright;
uniform float uTime;
uniform float uAspect;
uniform vec2 uCentre;
varying vec2 vUv;

float smokeAt(vec2 p) {
    if (uHasTex > 0.5) return textureLod(uSmokeTex, p, 2.0).r * 3.0;
    return 0.35 + 0.35 * sin(p.x * 19.0 + sin(p.y * 13.0)) * sin(p.y * 23.0);
}

void main() {
    vec2 fromCentre = vUv - uCentre;
    vec2 even = vec2(fromCentre.x * uAspect, fromCentre.y);
    float away = length(even);
    vec2 at = vUv;
    at -= fromCentre * (uStretch * 0.22 * away * away);
    at += uShimmer * 0.0022 * vec2(sin(vUv.y * 31.0 + uTime * 5.0) + sin(vUv.y * 13.0 - uTime * 3.1), sin(vUv.x * 27.0 + uTime * 4.3) + sin(vUv.x * 11.0 - uTime * 2.7));
    if (uRipple > 0.0 && away > 0.001) {
        vec2 ring = vec2(atan(even.y, even.x) / 6.2831853 * 3.0, log(away + 0.03) * 0.7 - uTime * 0.22);
        vec2 push = vec2(smokeAt(ring), smokeAt(ring + vec2(0.37, 0.61))) - 0.36;
        at += push * uRipple * 0.03 * smoothstep(0.02, 0.3, away);
    }
    vec2 outward = at - uCentre;
    vec3 sum = vec3(0.0);
    float total = 0.0;
    for (int i = 0; i < 8; i++) {
        float f = float(i) / 7.0;
        vec2 p = at - outward * (uSmear * 0.14 * f);
        float apart = uSplit * 0.016 * (0.4 + away);
        float weight = 1.0 - 0.7 * f;
        sum += weight * vec3(texture2D(tScene, p - outward * apart).r, texture2D(tScene, p).g, texture2D(tScene, p + outward * apart).b);
        total += weight;
    }
    vec3 seen = sum / total;
    float light = dot(seen, vec3(0.2126, 0.7152, 0.0722));
    float flash = 0.0;
    if (uFlash > 0.0 && away > 0.001) {
        float threads = smokeAt(vec2(atan(even.y, even.x) / 6.2831853 * 5.0 + 0.3, log(away + 0.03) * 1.1 - uTime * 0.5));
        float top = uHasTex > 0.5 ? 0.72 : 0.5;
        flash = uFlash * smoothstep(top, top + 0.3, threads) * (0.5 + 0.5 * sin(uTime * 9.0 + threads * 20.0));
    }
    vec3 tinted = mix(uTintMain, uTintBright, max(smoothstep(0.25, 0.8, light), flash)) * light * 1.5 * (1.0 + 1.6 * flash);
    gl_FragColor = vec4(mix(seen, tinted, uTint), 1.0);
    #include <colorspace_fragment>
}`;

// Two vignettes laid over the finished picture in faster-than-light: darker towards the edges (uEdges), or darker in
// the middle (uCentre). Each is a piecewise-linear falloff over an ellipse the shape of the view.
export const VIGNETTE_FRAGMENT = `
uniform float uEdges;
uniform float uCentre;
varying vec2 vUv;

float ramp(float r, vec4 at, vec4 dark) {
    if (r <= at.x) return dark.x;
    if (r <= at.y) return mix(dark.x, dark.y, (r - at.x) / (at.y - at.x));
    if (r <= at.z) return mix(dark.y, dark.z, (r - at.y) / (at.z - at.y));
    if (r <= at.w) return mix(dark.z, dark.w, (r - at.z) / (at.w - at.z));
    return dark.w;
}

void main() {
    vec2 off = vUv - 0.5;
    float edges = ramp(length(off / 0.72), vec4(0.38, 0.62, 0.85, 1.0), vec4(0.0, 0.3, 0.72, 0.95));
    float centre = ramp(length(off / 0.62), vec4(0.0, 0.3, 0.55, 0.78), vec4(0.92, 0.6, 0.22, 0.0));
    float dark = 1.0 - (1.0 - edges * uEdges) * (1.0 - centre * uCentre);
    gl_FragColor = vec4(0.0, 0.0, 0.0, dark);
}`;

// The stars: every star is one small square patch, all of them drawn in one go. A star is a direction (aDir), not a
// place, so the camera's turning moves it and nothing else does; it is drawn at the far end of the depth range, so
// anything in the scene hides it. aColor is its colour; aStar its light (1 just reaches full white at its middle in a
// view 1080 high) and a number of its own that sets the pace of its twinkle. uScale is the view's real height over
// 1080: a star's light is the same whatever the picture's size, so on a finer picture, where a pixel is a smaller
// piece of sky, each pixel gets more of it and the star is a finer, harder point. The patch is only as big as the
// star's skirt can be seen, which for most stars is no further than the middle itself. What shapes a star and its
// twinkle comes in as numbers (uSpill, uSpillReach, uTwinkle, uLean, and uMiddle below: see starUniforms), so the
// look can be changed while the scene runs without making the program again.
export const STAR_VERTEX = `
attribute vec3 aDir;
attribute vec3 aColor;
attribute vec2 aStar;
uniform vec2 uViewport;
uniform float uScale;
uniform float uTime;
uniform vec4 uSpill;
uniform float uSpillReach;
uniform vec4 uTwinkle;
uniform float uLean;
varying vec3 vLight;
varying vec2 vMiddle;
varying vec2 vSkirt;
void main() {
    // The brighter stars rise and fall a little, each at its own two paces, and lean warmer and cooler as they do.
    float own = aStar.y;
    float lively = smoothstep(0.0, 1.0, log(max(aStar.x, 0.000001) / uTwinkle.y) / 2.3026);
    float pace = 6.2832 / mix(uTwinkle.z, uTwinkle.w, own);
    float wave = 0.6 * sin(uTime * pace + own * 61.0) + 0.4 * sin(uTime * pace * 0.37 + own * 17.0);
    float lean = uLean * lively * sin(uTime * pace * 0.61 + own * 29.0);
    float light = aStar.x * uSpill.x * uScale * uScale * (1.0 + uTwinkle.x * lively * wave);
    vLight = aColor * vec3(1.0 + lean, 1.0, 1.0 - lean) * light;
    // How far out the skirt can still be seen: nowhere, for a star without light to spare.
    float width = uSpill.z * uScale;
    float shows = light * uSpill.y / (6.2832 * width * width * uSpill.w);
    float reach = min(width * sqrt(max(0.0, pow(shows, 0.6667) - 1.0)), uSpillReach * uScale);
    vSkirt = vec2(reach, width);
    vec4 middle = projectionMatrix * vec4(mat3(viewMatrix) * aDir, 1.0);
    vMiddle = (middle.xy / middle.w * 0.5 + 0.5) * uViewport;
    middle.xy += position.xy * (2.0 * (reach + 2.5) / uViewport) * middle.w;
    middle.z = middle.w;
    gl_Position = middle;
}`;

// Each pixel takes the share of the star's middle that falls inside it, worked out exactly (the middle is a bell
// curve, summed over the pixel's square), so a star narrower than a pixel is still a steady point: as it crosses the
// pixel grid its light passes from one pixel to the next and none is lost or gained. The skirt is added to that,
// faded to nothing at the patch's edge. Light above full white is simply cut off, which is what leaves a bright
// star a hard white middle with its colour in the glow round it.
export const STAR_FRAGMENT = `
uniform vec2 uMiddle;
varying vec3 vLight;
varying vec2 vMiddle;
varying vec2 vSkirt;

// How much of a bell curve lies below each of two points: a close fit, good to a part in two thousand.
vec2 below(vec2 x) {
    vec2 a = abs(x);
    vec2 d = 1.0 + a * (${BELL_FIT[0]} + a * (${BELL_FIT[1]} + a * (${BELL_FIT[2]} + a * ${BELL_FIT[3]})));
    d *= d;
    return 0.5 + 0.5 * sign(x) * (1.0 - 1.0 / (d * d));
}

void main() {
    vec2 off = gl_FragCoord.xy - vMiddle;
    vec2 share = below((off + 0.5) * uMiddle.x) - below((off - 0.5) * uMiddle.x);
    float light = uMiddle.y * share.x * share.y;
    float away = dot(off, off);
    if (away < vSkirt.x * vSkirt.x) {
        float edge = 1.0 - away / (vSkirt.x * vSkirt.x);
        float wide = 1.0 + away / (vSkirt.y * vSkirt.y);
        light += (1.0 - uMiddle.y) * edge * edge * 0.1591549 / (vSkirt.y * vSkirt.y * wide * sqrt(wide));
    }
    gl_FragColor = vec4(vLight * light, 1.0);
    #include <colorspace_fragment>
}`;

// The glow of the band of stars, drawn over the whole view behind everything. Each pixel's direction is turned into
// an angle round the band (from uCentre towards uSide) and an angle off it (towards uPole), and the glow's picture
// (uMap, see makeHaze) is read there: its strength, and how much of the warm colour to take. It is one layer, so it
// comes out the same drawn straight to the screen or through the off-screen picture. A little noise fixed to the
// pixels is added to light this faint, without which it would show as steps.
export const HAZE_VERTEX = `
varying vec3 vRay;
void main() {
    // The way each corner of the view looks, worked out from the lens directly: undoing the whole projection loses
    // all its precision between a near and a far plane as far apart as this camera's.
    vec3 seen = vec3((position.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (position.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0);
    vRay = transpose(mat3(viewMatrix)) * seen;
    gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

export const HAZE_FRAGMENT = `
uniform sampler2D uMap;
uniform vec3 uPole;
uniform vec3 uCentre;
uniform vec3 uSide;
uniform vec3 uWarm;
uniform vec3 uCool;
uniform float uStrength;
varying vec3 vRay;
void main() {
    vec3 dir = normalize(vRay);
    float off = asin(clamp(dot(dir, uPole), -1.0, 1.0));
    float along = atan(dot(dir, uSide), dot(dir, uCentre));
    vec2 at = vec2(along / 6.2831853 + 0.5, off / ${((2 * HAZE_REACH * Math.PI) / 180).toFixed(6)} + 0.5);
    vec4 glow = at.y <= 0.0 || at.y >= 1.0 ? vec4(0.0) : textureLod(uMap, at, 0.0);
    gl_FragColor = vec4(mix(uCool, uWarm, glow.g) * (glow.r * uStrength), 1.0);
    #include <colorspace_fragment>
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    gl_FragColor.rgb += (grain - 0.5) / 255.0 * step(0.0001, glow.r);
}`;
