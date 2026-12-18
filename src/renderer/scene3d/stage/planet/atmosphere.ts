// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A planet's air. Air is not a surface, so it is not drawn as one: along a line of sight the shader walks through the
// air, from where the line enters it to where it leaves or meets something, and adds up the sunlight the air along
// the way scatters towards the eye. The air is densest at the ground and thins with height. Each bit of that light
// has crossed air twice, from the sun to the point and from the point to the eye, and lost the colours the air
// scatters most on the way. That one sum gives the light along the limb, the haze over ground seen at a low angle,
// the warm band where day meets night, and the dark of the planet's own shadow, with no part painted by hand.
//
// It is the usual single-scattering model. The walk along the line of sight is a fixed number of steps; the air
// between each step and the sun is worked out in one go (Schüler's approximation of the Chapman function) and not
// walked as well.
//
// Two things keep it from reading as a blue fog. The air is measured up from the ground it is over, so it lies on
// high ground as it does on low: the terrain here is drawn several times taller than real terrain, and against air
// of real depth it would otherwise stand clear of it and show hard to the horizon. And there are two layers: the air
// itself, which scatters blue, and a haze a third as high that scatters all colours alike. The haze is what pales
// distant ground and puts a thin light line along the limb, with the blue above it.
//
// It is used in two places with the same code. The ground and the clouds each mix in the air in front of them, in
// their own shaders and before their colour is tone-mapped. A sphere at the top of the air draws what is left: the
// sky beyond the planet's edge.

import * as THREE from "three";

/** How deep the air is, as a share of the planet's radius. About Earth's: a skin on a planet thousands of kilometres across. */
export const AIR_DEPTH = 0.012;
/** The height over which the air thins by a factor of e, as a share of its depth. */
export const AIR_THINNING = 0.16;
/**
 * How much of its most scattered colour a beam loses going straight up through all the air. Earth's blue loses about
 * 0.27, which from space lays a pale cast over the whole day side: blue over warm ground greys it, and the planet
 * reads dull. Here it is a twentieth of that, too little to see over ground looked down on. What is left is the
 * part that depends on the planet being round: a line of sight that skims the ground runs through some sixty times
 * as much air as one straight down, nearly all of that within the last few degrees before the horizon.
 */
export const AIR_AMOUNT = 0.012;
/** The same for the haze. */
export const HAZE_AMOUNT = 0.004;
/**
 * How many times brighter the air's light is drawn than the sum gives. The sum counts light scattered once; with so
 * little air that is a faint line. This is what makes the horizon read.
 */
export const AIR_GLOW = 2;
/**
 * Over ground, the air counts only where the line of sight skims it: in full when it meets the ground at this many
 * degrees or less, and not at all above the second figure. This is a choice, not physics. Real air lays a little
 * light over everything seen through it, and even a little lifts the shadows and greys warm ground, which was
 * measured to cost the home planet over a third of its colour. So the face of a planet is drawn with no air in
 * front of it, and the air shows where it is expected: along the horizon and the limb.
 */
export const SKIM_FULL = 2;
export const SKIM_NONE = 9;
/** How many times faster than the air the haze thins with height. */
export const HAZE_LOW = 3;
/** How far forwards haze throws light: 0 is evenly, towards 1 a tight glow round the sun. */
export const HAZE_FORWARD = 0.55;
/**
 * The shader code for the air, for a shader that then calls airLight(). Everything is in view space, where the eye
 * is at the origin: small numbers, however far the planet is from the world's origin.
 */
export function airChunk(steps: number): string {
    const count = Math.max(4, Math.round(steps));
    return `
uniform vec3 uAirCentre;
uniform vec3 uAirSun;
uniform float uAirDepth;
uniform float uAirThinning;
uniform vec3 uAir;
uniform float uAirHaze;
uniform vec3 uAirLight;

// From a point at radius r where the air is \`thick\` (1 at the ground), towards the sun standing at cosine mu from
// straight up: x is the air on the way to space, as a length of ground air; y is how much of the sun is clear of
// the planet. A sun below the horizontal shines through a lowest point on the way, and is hidden once that point is
// under the ground.
vec2 airTowardsSun(float r, float thick, float mu, float ground) {
    float grazing = sqrt(1.5707963 * r * uAirThinning);
    float above = thick * grazing / ((grazing - 1.0) * abs(mu) + 1.0);
    if (mu >= 0.0) return vec2(above / uAirThinning, 1.0);
    float lowest = r * sqrt(max(0.0, 1.0 - mu * mu));
    float through = 2.0 * exp((ground - lowest) * uAirThinning) * sqrt(1.5707963 * lowest * uAirThinning) - above;
    return vec2(through / uAirThinning, smoothstep(-1.0, 0.0, (lowest - ground) * uAirThinning));
}

// How much the air counts over ground at the point p (from the planet's centre) seen along d: 1 where the line of
// sight skims the ground, 0 where it comes down on it more steeply. See SKIM_FULL.
float airSkim(vec3 d, vec3 p) {
    return 1.0 - smoothstep(${Math.sin((SKIM_FULL * Math.PI) / 180).toFixed(4)}, ${Math.sin((SKIM_NONE * Math.PI) / 180).toFixed(4)}, dot(-d, normalize(p)));
}

// The light the air adds along the line of sight in direction d, as far as the distance given, over ground at the
// radius given. \`kept\` is how much of what lies at that distance comes through the air in front of it.
vec3 airLight(vec3 d, float far, float ground, out vec3 kept) {
    kept = vec3(1.0);
    // Where the line crosses the top of the air.
    float top = ground + uAirDepth;
    float b = dot(uAirCentre, d);
    float inside = b * b - dot(uAirCentre, uAirCentre) + top * top;
    if (inside < 0.0) return vec3(0.0);
    float from = max(b - sqrt(inside), 0.0);
    float to = min(b + sqrt(inside), far);
    if (to <= from) return vec3(0.0);

    float stride = (to - from) / float(${count});
    // In each pair, x is the air and y the haze, which lies lower.
    vec2 crossed = vec2(0.0);
    vec3 fromAir = vec3(0.0);
    vec3 fromHaze = vec3(0.0);
    for (int i = 0; i < ${count}; i++) {
        vec3 p = d * (from + (float(i) + 0.5) * stride) - uAirCentre;
        float r = length(p);
        float thick = exp((ground - r) * uAirThinning);
        vec2 here = vec2(thick, pow(thick, ${HAZE_LOW.toFixed(1)})) * stride;
        vec2 sun = airTowardsSun(r, thick, dot(p, uAirSun) / r, ground);
        vec3 reaching = sun.y * exp(-uAir * (crossed.x + 0.5 * here.x + sun.x) - uAirHaze * (crossed.y + 0.5 * here.y));
        fromAir += here.x * reaching;
        fromHaze += here.y * reaching;
        crossed += here;
    }
    kept = exp(-uAir * crossed.x - uAirHaze * crossed.y);

    // How much of the light scattered at a point goes towards the eye, by the angle it turns through.
    float turn = dot(d, uAirSun);
    float evenly = 0.0596831 * (1.0 + turn * turn);
    float forwards = 0.0795775 * ${(1 - HAZE_FORWARD * HAZE_FORWARD).toFixed(4)} / pow(${(1 + HAZE_FORWARD * HAZE_FORWARD).toFixed(4)} - ${(2 * HAZE_FORWARD).toFixed(4)} * turn, 1.5);
    return uAirLight * (fromAir * uAir * evenly + fromHaze * uAirHaze * forwards);
}`;
}

const SKY_VERTEX = `
varying vec3 vView;
void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vView = view.xyz;
    gl_Position = projectionMatrix * view;
}`;

const skyFragment = (steps: number) => `
varying vec3 vView;
uniform float uAirSkyline;
#ifndef TONE_MAPPING
#include <tonemapping_pars_fragment>
#endif
${airChunk(steps)}
void main() {
    vec3 kept;
    vec3 light = airLight(normalize(vView), 1e9, uAirSkyline, kept);
    // Laid over the stars: they are dimmed by the air in front of them, and the air's own light is added.
    gl_FragColor = vec4(ACESFilmicToneMapping(light), 1.0 - dot(kept, vec3(1.0 / 3.0)));
    #include <colorspace_fragment>
}`;

export interface Air {
    /** The sky beyond the planet's edge: a sphere at the top of the air. Add it to the planet at its centre. */
    sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
    /** The air's uniforms, for a shader that includes airChunk(): share the objects, do not copy them. */
    uniforms: Record<string, THREE.IUniform>;
    /** Once a frame, before drawing: the camera, and the unit direction to the sun in the world. */
    update(camera: THREE.Camera, sun: THREE.Vector3): void;
}

/**
 * The air round a planet, in the units of whatever the sky is added to. `skyline` is the radius of the ground that
 * typically stands along the planet's edge, which the sky is measured up from. `colour` is the colour the air
 * scatters most, `amount` scales how much air there is (1 is AIR_AMOUNT), `light` is the sun's colour times its
 * strength, and `steps` is how finely the sky's lines of sight are walked.
 */
export function makeAir(options: { skyline: number; colour: THREE.ColorRepresentation; amount: number; light: THREE.Color; steps: number }): Air {
    // Only the colour's balance is used, with its strongest part as the full amount.
    const tint = new THREE.Color(options.colour);
    tint.multiplyScalar(1 / Math.max(tint.r, tint.g, tint.b, 1e-4));
    const uniforms = {
        uAirCentre: { value: new THREE.Vector3() },
        uAirSun: { value: new THREE.Vector3(0, 0, 1) },
        uAirSkyline: { value: 1 },
        uAirDepth: { value: AIR_DEPTH },
        uAirThinning: { value: 1 },
        uAir: { value: new THREE.Vector3() },
        uAirHaze: { value: 0 },
        uAirLight: { value: options.light.clone().multiplyScalar(AIR_GLOW) },
    };
    const material = new THREE.ShaderMaterial({
        vertexShader: SKY_VERTEX,
        fragmentShader: skyFragment(options.steps),
        uniforms,
        // The sphere's far side is drawn, so it is hidden wherever the planet is in front and shows only as sky.
        side: THREE.BackSide,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), material);
    sky.scale.setScalar(options.skyline * (1 + AIR_DEPTH));
    sky.frustumCulled = false;
    sky.renderOrder = 3;
    const centre = new THREE.Vector3();
    const size = new THREE.Vector3();
    return {
        sky,
        uniforms,
        update(camera, sun) {
            // Worked out here in full precision and handed over small. Sizes are measured each frame, as the planet
            // sits in a scaled group.
            sky.updateWorldMatrix(true, false);
            camera.updateMatrixWorld();
            const skyline = size.setFromMatrixScale(sky.matrixWorld).x / (1 + AIR_DEPTH);
            const thinning = 1 / (AIR_DEPTH * AIR_THINNING * skyline);
            uniforms.uAirCentre.value.copy(centre.setFromMatrixPosition(sky.matrixWorld)).applyMatrix4(camera.matrixWorldInverse);
            uniforms.uAirSun.value.copy(sun).transformDirection(camera.matrixWorldInverse);
            uniforms.uAirSkyline.value = skyline;
            uniforms.uAirDepth.value = AIR_DEPTH * skyline;
            uniforms.uAirThinning.value = thinning;
            // Straight up through all the air is 1 / thinning of ground air, and through all the haze that over
            // HAZE_LOW, so these lose the stated amounts over it.
            uniforms.uAir.value.set(tint.r, tint.g, tint.b).multiplyScalar(AIR_AMOUNT * options.amount * thinning);
            uniforms.uAirHaze.value = HAZE_AMOUNT * options.amount * thinning * HAZE_LOW;
        },
    };
}
