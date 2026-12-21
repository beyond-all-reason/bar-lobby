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
// itself, which scatters one colour most, and a haze a third as high that scatters all colours alike. The haze is
// what pales distant ground and puts a thin light line along the limb, with the sky's colour above it.
//
// No colour of the sky is painted. The air is given what it scatters most (a planet's sky colour) and how much of
// it there is, and the rest follows from the sum. Where there is little air on the line of sight the light is the
// sky's colour, and fades to black with height. Where there is a great deal, low along the horizon, every colour has
// been scattered as much as it can be and the light pales towards the sun's own colour. In between, the colours
// the air scatters least give out first, so the band runs pale, then the sky's colour, then deeper, then black.
// Sunlight that has come a long way through the air has lost the sky's colour on the way, so a low sun, the
// day-night edge and the limb with the sun behind it take the opposite cast: orange under a blue sky, blue under
// an amber one. The ground seen at a low angle is hazed by the same sum, so it pales into the colour the sky
// beyond it starts with.
//
// All of that needs enough air to show. With the little a planet has when its file says nothing (AIR_AMOUNT), the
// air is a thin pale line along the planet's edge and none of the colours above have room to appear. A planet's
// file can give it more, and its own sky: see AirLook.
//
// A planet's air may also have two things in it that Earth's has, each off unless the planet's file asks for it
// and each one more term in the same sum. An absorber takes some colours out of a beam without sending them
// anywhere, so it colours only light that has crossed a great deal of air: the horizon, the planet's edge, the
// low sun (AirAbsorb). An airglow is a thin layer high up that gives off light of its own, which shows as a fine
// line off the planet's edge, clearest on the night side (Airglow).
//
// Three things here are choices for the picture and not physics. Over ground, the air only counts where the line
// of sight skims it (SKIM_FULL). The light may be drawn brighter than the sum gives, and the sun's long way in may
// be made to count for more or less (`glow` and `sunset` in AirLook). And the light is brought under what a
// screen can show in a way that keeps its colour (airHeld). A fourth belongs to the airglow: how much of it is
// left where its layer is sunlit.
//
// It is used in two places with the same code. The ground and the clouds each mix in the air in front of them, in
// their own shaders and before their colour is tone-mapped. A sphere at the top of the air draws what is left: the
// sky beyond the planet's edge.

import * as THREE from "three";

/** How deep the air is, as a share of the planet's radius, unless the planet says otherwise. About Earth's: a skin on a planet thousands of kilometres across. */
export const AIR_DEPTH = 0.012;
/** The height over which the air thins by a factor of e, as a share of its depth. */
export const AIR_THINNING = 0.16;
/**
 * How much of its most scattered colour a beam loses going straight up through all the air. Earth's blue loses about
 * 0.27, which from space lays a pale cast over the whole day side: blue over warm ground greys it, and the planet
 * reads dull. Here it is a twentieth of that, too little to see over ground looked down on. What is left is the
 * part that depends on the planet being round: a line of sight that skims the ground runs through some sixty times
 * as much air as one straight down, nearly all of that within the last few degrees before the horizon.
 *
 * At this amount even that long line loses only about half of the colour, which is too little for the horizon to pale
 * or a low sun to redden: a planet that is to show those has about ten times as much, set in its own file.
 */
export const AIR_AMOUNT = 0.012;
/** The same for the haze. */
export const HAZE_AMOUNT = 0.004;
/**
 * How many times brighter the air's light is drawn than the sum gives. The sum counts light scattered once; with so
 * little air that is a faint line. This is what makes the horizon read. A planet may have its own figure: one with
 * ten times the air is bright enough at 1, which is the sum as it comes out.
 */
export const AIR_GLOW = 2;
/**
 * Over ground, the air counts only where the line of sight skims it: in full when it meets the ground at this many
 * degrees or less, and not at all above the second figure. This is a choice, not physics. Real air lays a little
 * light over everything seen through it, and even a little lifts the shadows and greys warm ground, which was
 * measured to cost the home planet over a third of its colour. So the face of a planet is drawn with no air in
 * front of it, and the air shows where it is expected: along the horizon and the limb.
 *
 * These are for a camera close over the ground, where ground met at a few degrees fills much of the view.
 */
export const SKIM_FULL = 2;
export const SKIM_NONE = 9;
/**
 * The same for a camera far out, where ground met at these angles is only the planet's outermost edge: a wider run
 * of it, so the ground at the edge pales into the colour the sky beyond starts with, and there is no line where
 * land meets air. The camera's height over the ground, in planet radii, goes from the first set to this one
 * between SKIM_FAR_FROM and SKIM_FAR_TO.
 */
export const SKIM_FULL_FAR = 5;
export const SKIM_NONE_FAR = 25;
export const SKIM_FAR_FROM = 0.15;
export const SKIM_FAR_TO = 1.5;

/** The sines of the two angles of the skim for a camera at a height over the ground, in planet radii: full within the first, none beyond the second. */
export function airSkimFor(height: number): [number, number] {
    const far = THREE.MathUtils.smoothstep(height, SKIM_FAR_FROM, SKIM_FAR_TO);
    const sine = (near: number, out: number) => Math.sin(THREE.MathUtils.degToRad(near + (out - near) * far));
    return [sine(SKIM_FULL, SKIM_FULL_FAR), sine(SKIM_NONE, SKIM_NONE_FAR)];
}
/**
 * The air's settings that a planet may have its own of, in its planet.json (see look.ts). They can be changed while
 * the planet is on show: see Air.set().
 */
export interface AirLook {
    /**
     * The colour of the planet's sky, as "#rrggbb": what its air scatters most. Only the colour's balance is used.
     * The light left in a beam that has come a long way through the air is what the air did not scatter, so a
     * planet's low sun and its day-night edge take the opposite cast: orange under a blue sky, blue under an amber one.
     */
    colour: string;
    /** How much air there is, haze and all: 1 is AIR_AMOUNT. 0 is a planet with no air. */
    amount: number;
    /** How much haze there is for that much air: 1 is HAZE_AMOUNT. */
    haze: number;
    /** How deep the air is, as a share of the planet's radius. Its light fades out over this height. */
    depth: number;
    /** How many times brighter the air's light is drawn than the sum gives. */
    glow: number;
    /**
     * How strongly sunlight is dimmed and coloured by the air it crosses on its way in: 1 is what the sums give, 0
     * leaves the low sun's light as white as the high sun's, and more than 1 makes more of a planet's sunset.
     */
    sunset: number;
    absorb: AirAbsorb;
    airglow: Airglow;
}

/**
 * Something mixed through the air that takes light out of a beam without scattering it anywhere, as the ozone in
 * Earth's air does. It is everywhere the air is, in the same proportion, so it counts by how much air a beam has
 * crossed: next to nothing looking down through the air, a great deal along the horizon, at the planet's edge, and
 * on a low sun's long way in. Those are where it colours the light, towards what it lets through, and the sky
 * overhead stays the planet's own. None unless the planet's file asks for it.
 */
export interface AirAbsorb {
    /** The colour it lets through, as "#rrggbb". Only the colour's balance is used: it takes most of what the colour has least of. */
    colour: string;
    /** How much of it there is: at 1 it takes as much of the colour it takes most as the air scatters of the colour it scatters most. 0 is none. */
    amount: number;
}

/**
 * A thin layer high in the air that gives off light of its own, as the airglow of Earth's upper air does. Looked
 * down through, it is too faint to see. Looked along, at the planet's edge, the line of sight runs a long way
 * inside it, and it shows as a fine bright line standing off the edge and fading inwards over the planet. It is
 * the only light on the night side's edge. None unless the planet's file asks for it.
 */
export interface Airglow {
    /** The colour of its light, as "#rrggbb". Only the colour's balance is used. */
    colour: string;
    /** How bright it is: the light a line of sight gathers for each planet radius it runs through the middle of the layer. 0 is none. */
    strength: number;
    /** How high the middle of the layer stands over the ground, as a share of the planet's radius. */
    height: number;
    /** How thick the layer is, as a share of the planet's radius: its light falls away over this either side of its middle. */
    thickness: number;
    /** How much of its strength it has where the layer is in sunlight: 1 is the same all round, 0 is the night side only. This one is a choice for the picture. */
    day: number;
}

/** The colour the air scatters most, unless the planet says otherwise: the renderer's own default for a planet's air. */
export const AIR_COLOUR = "#84ceea";
/** What an absorber lets through unless told otherwise: blue, as ozone does, which is what keeps Earth's twilight blue. */
export const ABSORB_COLOUR = "#a0c8ff";
/** The colour of airglow unless told otherwise: the green of oxygen high in Earth's air. */
export const AIRGLOW_COLOUR = "#70ff80";
/** The air of a planet whose file says nothing of it. */
export const AIR_LOOK: Readonly<AirLook> = {
    colour: AIR_COLOUR,
    amount: 1,
    haze: 1,
    depth: AIR_DEPTH,
    glow: AIR_GLOW,
    sunset: 1,
    absorb: { colour: ABSORB_COLOUR, amount: 0 },
    airglow: { colour: AIRGLOW_COLOUR, strength: 0, height: 0.03, thickness: 0.004, day: 0.25 },
};
/** How many thicknesses over its middle the airglow layer is taken to end: its light there is a hundredth of its most. */
export const AIRGLOW_REACH = 3;

/** How high the air has to be walked to take in all of it, as a share of the planet's radius: its own depth, or the top of its airglow if that is higher. */
export function airReach(look: Pick<AirLook, "depth" | "airglow">): number {
    return look.airglow.strength > 0 ? Math.max(look.depth, look.airglow.height + AIRGLOW_REACH * look.airglow.thickness) : look.depth;
}
/**
 * The most of any colour the air's light is drawn with, before the picture's tone curve, which light of any
 * strength is brought under with its colour kept: see airHeld() in airChunk(). Light of this strength is drawn at
 * half of it.
 */
export const AIR_BRIGHTEST = 1.1;

/** A colour as "#rrggbb", from that or from the number the renderer's settings keep colours as; `otherwise` if it is neither. */
export function colourText(value: unknown, otherwise: string = AIR_COLOUR): string {
    if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim())) return value.trim().toLowerCase();
    if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 0xffffff) return `#${value.toString(16).padStart(6, "0")}`;
    return otherwise;
}

/**
 * How strongly the air scatters red, green and blue, from the colour of its sky: the colour's balance in linear
 * light, with its strongest part as 1.
 */
export function airScatter(colour: string): [number, number, number] {
    const tint = new THREE.Color(colourText(colour));
    const most = Math.max(tint.r, tint.g, tint.b, 1e-4);
    return [tint.r / most, tint.g / most, tint.b / most];
}

/**
 * A sky colour as two numbers to tune it by: its hue in degrees round the colour wheel, and how pure it is, from 0
 * (air that scatters every colour alike, a white sky) to 1 (air that scatters one colour only). Worked out on the
 * scattering strengths, which is what the two numbers then change.
 */
export function skyHue(colour: string): { hue: number; purity: number } {
    const [r, g, b] = airScatter(colour);
    const spread = 1 - Math.min(r, g, b);
    if (spread < 1e-6) return { hue: 0, purity: 0 };
    const sixth = r >= g && r >= b ? ((g - b) / spread + 6) % 6 : g >= b ? (b - r) / spread + 2 : (r - g) / spread + 4;
    return { hue: (sixth * 60) % 360, purity: spread };
}

/** The sky colour with that hue and purity, as "#rrggbb". */
export function skyColour(hue: number, purity: number): string {
    const sixth = (((hue % 360) + 360) % 360) / 60;
    const kept = Math.min(1, Math.max(0, purity));
    // Each of red, green and blue is whole within a sixth of a turn either side of its own hue, and falls to nothing over the next sixth.
    const part = (own: number) => 1 - kept * Math.min(1, Math.max(0, Math.abs(((sixth - own + 9) % 6) - 3) - 1));
    return `#${new THREE.Color().setRGB(part(0), part(2), part(4), THREE.LinearSRGBColorSpace).getHexString()}`;
}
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
uniform float uAirSunset;
uniform vec2 uAirSkim;
uniform vec3 uAirAbsorb;
uniform vec3 uAirGlow;
uniform vec3 uAirGlowAt;

// How much of the airglow layer's full light a stretch of the line of sight has on average, the stretch running
// from one height to another, both counted from the layer's middle in thicknesses. The layer's light falls away
// either side of its middle as 1 / cosh squared, whose sum over a stretch is known exactly, so a layer far thinner
// than a step is still counted in full, and the same from one pixel to the next.
float airGlowOver(float low, float high) {
    float gap = high - low;
    float one = tanh(low);
    return abs(gap) > 0.001 ? (tanh(high) - one) / gap : 1.0 - one * one;
}

// From a point at radius r where the air is \`thick\` (1 at the ground) and thins by e over 1 / thinning, towards
// the sun standing at cosine mu from straight up: x is the air on the way to space, as a length of ground air; y is
// how much of the sun is clear of the planet. A sun below the horizontal shines through a lowest point on the way,
// and is hidden once that point is under the ground.
vec2 airTowardsSun(float r, float thick, float mu, float ground, float thinning) {
    float grazing = sqrt(1.5707963 * r * thinning);
    float above = thick * grazing / ((grazing - 1.0) * abs(mu) + 1.0);
    if (mu >= 0.0) return vec2(above / thinning, 1.0);
    float lowest = r * sqrt(max(0.0, 1.0 - mu * mu));
    float through = 2.0 * exp((ground - lowest) * thinning) * sqrt(1.5707963 * lowest * thinning) - above;
    return vec2(through / thinning, smoothstep(-1.0, 0.0, (lowest - ground) * thinning));
}

// The air's light brought within what the screen can show. The picture's tone curve works on red, green and blue
// apart, so light many times too bright comes out of it white whatever its colour was, and flat: the low sun's side
// of the horizon was a white band with hard edges. Here the light's strongest colour is brought under a ceiling it
// only nears, and the other two are brought down by as much, so light of any strength keeps the colour the air gave
// it and brighter light is still drawn brighter.
vec3 airHeld(vec3 light) {
    float most = max(light.r, max(light.g, light.b));
    return light * (${AIR_BRIGHTEST.toFixed(2)} / (most + ${AIR_BRIGHTEST.toFixed(2)}));
}

// How much the air counts over ground at the point p (from the planet's centre) seen along d: 1 where the line of
// sight skims the ground, 0 where it comes down on it more steeply. See SKIM_FULL.
float airSkim(vec3 d, vec3 p) {
    return 1.0 - smoothstep(uAirSkim.x, uAirSkim.y, dot(-d, normalize(p)));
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
    // Each pixel takes its steps a little further along or back than its neighbours, so that where the light changes
    // quickly along the line (the planet's shadow, the last of a low sun) the steps show as fine grain and not as
    // rings round the planet.
    float shift = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    // In each pair, x is the air and y the haze, which lies lower.
    vec2 crossed = vec2(0.0);
    vec3 fromAir = vec3(0.0);
    vec3 fromHaze = vec3(0.0);
    // What a beam loses to the air: what the air scatters out of it, and what an absorber mixed through the air
    // takes. Only the first is seen again as the sky's light.
    vec3 lost = uAir + uAirAbsorb;
    // The airglow gathered along the line, and where the step now being taken began, in thicknesses from the
    // layer's middle.
    vec3 fromGlow = vec3(0.0);
    float glowFrom = (length(d * from - uAirCentre) - ground - uAirGlowAt.x) * uAirGlowAt.y;
    for (int i = 0; i < ${count}; i++) {
        vec3 p = d * (from + (float(i) + shift) * stride) - uAirCentre;
        float r = length(p);
        float thick = exp((ground - r) * uAirThinning);
        vec2 here = vec2(thick, pow(thick, ${HAZE_LOW.toFixed(1)})) * stride;
        // The sunlight that gets here has crossed air and haze on its way in, and lost to them what they scatter:
        // by a low sun's long way in, most of the sky's own colour.
        float mu = dot(p, uAirSun) / r;
        vec2 sun = airTowardsSun(r, thick, mu, ground, uAirThinning);
        float sunHaze = airTowardsSun(r, here.y / stride, mu, ground, uAirThinning * ${HAZE_LOW.toFixed(1)}).x;
        // And what is sent on towards the eye from here crosses the air between.
        vec3 through = exp(-lost * (crossed.x + 0.5 * here.x) - uAirHaze * (crossed.y + 0.5 * here.y));
        vec3 reaching = sun.y * exp(-uAirSunset * (lost * sun.x + uAirHaze * sunHaze)) * through;
        fromAir += here.x * reaching;
        fromHaze += here.y * reaching;
        if (uAirGlowAt.y > 0.0) {
            // The step in two stretches, either side of where it was looked at, so that a line that dips into the
            // layer and out again within one step is still counted. Its light is the layer's own, less where the
            // layer is sunlit by the planet's choice, and is dimmed by the air it then crosses like any other.
            float glowHere = (r - ground - uAirGlowAt.x) * uAirGlowAt.y;
            float glowTo = (length(d * (from + float(i + 1) * stride) - uAirCentre) - ground - uAirGlowAt.x) * uAirGlowAt.y;
            float inLayer = shift * airGlowOver(glowFrom, glowHere) + (1.0 - shift) * airGlowOver(glowHere, glowTo);
            fromGlow += inLayer * stride * mix(1.0, uAirGlowAt.z, sun.y) * through;
            glowFrom = glowTo;
        }
        crossed += here;
    }
    kept = exp(-lost * crossed.x - uAirHaze * crossed.y);

    // How much of the light scattered at a point goes towards the eye, by the angle it turns through.
    float turn = dot(d, uAirSun);
    float evenly = 0.0596831 * (1.0 + turn * turn);
    float forwards = 0.0795775 * ${(1 - HAZE_FORWARD * HAZE_FORWARD).toFixed(4)} / pow(${(1 + HAZE_FORWARD * HAZE_FORWARD).toFixed(4)} - ${(2 * HAZE_FORWARD).toFixed(4)} * turn, 1.5);
    return uAirLight * (fromAir * uAir * evenly + fromHaze * uAirHaze * forwards) + uAirGlow * fromGlow;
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
    gl_FragColor = vec4(ACESFilmicToneMapping(airHeld(light)), 1.0 - dot(kept, vec3(1.0 / 3.0)));
    #include <colorspace_fragment>
    // The air fades into space over a long dark run, which shows as steps on a screen of 256 levels. Under one level
    // of grain, different at each pixel, breaks the steps up. Where there is no air there is none.
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    gl_FragColor.rgb = max(gl_FragColor.rgb + grain / 255.0 * step(0.0005, gl_FragColor.g + gl_FragColor.a), vec3(0.0));
}`;

export interface Air {
    /** The sky beyond the planet's edge: a sphere at the top of the air. Add it to the planet at its centre. */
    sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
    /** The air's uniforms, for a shader that includes airChunk(): share the objects, do not copy them. */
    uniforms: Record<string, THREE.IUniform>;
    /** Once a frame, before drawing: the camera, and the unit direction to the sun in the world. */
    update(camera: THREE.Camera, sun: THREE.Vector3): void;
    /** Change the ground the sky is measured up from and the air's settings. They are used from the next update(). */
    set(skyline: number, look: AirLook): void;
}

/**
 * The air round a planet, in the units of whatever the sky is added to. `skyline` is the radius of the ground that
 * typically stands along the planet's edge, which the sky is measured up from. `look` is what the air scatters, how
 * much of it there is, how deep and how bright, `light` is the sun's colour times its strength, and `steps` is how
 * finely the sky's lines of sight are walked.
 */
export function makeAir(options: { skyline: number; look: AirLook; light: THREE.Color; steps: number }): Air {
    // What the air is drawn with now: set() changes these, update() reads them.
    const now = { skyline: options.skyline, look: options.look, reach: airReach(options.look), scatter: [0, 0, 0], taken: [0, 0, 0], shines: [0, 0, 0] };
    const take = (skyline: number, look: AirLook): void => {
        Object.assign(now, { skyline, look, reach: airReach(look), scatter: airScatter(look.colour), shines: airScatter(look.airglow.colour) });
        // An absorber takes most of what its colour has least of, and none of what it has most of.
        now.taken = airScatter(look.absorb.colour).map((through) => 1 - through);
    };
    take(options.skyline, options.look);
    const uniforms = {
        uAirCentre: { value: new THREE.Vector3() },
        uAirSun: { value: new THREE.Vector3(0, 0, 1) },
        uAirSkyline: { value: 1 },
        uAirDepth: { value: AIR_DEPTH },
        uAirThinning: { value: 1 },
        uAir: { value: new THREE.Vector3() },
        uAirHaze: { value: 0 },
        uAirLight: { value: options.light.clone().multiplyScalar(now.look.glow) },
        uAirSunset: { value: now.look.sunset },
        uAirSkim: { value: new THREE.Vector2(...airSkimFor(0)) },
        // What an absorber takes of each colour, for each length of ground air crossed. Nothing with none.
        uAirAbsorb: { value: new THREE.Vector3() },
        // The airglow's light for each length of line through the middle of its layer; and the layer's height over
        // the ground, one over its thickness (0 with no airglow, which is how the shader knows), and its share by day.
        uAirGlow: { value: new THREE.Vector3() },
        uAirGlowAt: { value: new THREE.Vector3() },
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
    sky.scale.setScalar(now.skyline * (1 + now.reach));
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
            const { look } = now;
            const skyline = size.setFromMatrixScale(sky.matrixWorld).x / (1 + now.reach);
            const thinning = 1 / (look.depth * AIR_THINNING * skyline);
            uniforms.uAirCentre.value.copy(centre.setFromMatrixPosition(sky.matrixWorld)).applyMatrix4(camera.matrixWorldInverse);
            uniforms.uAirSun.value.copy(sun).transformDirection(camera.matrixWorldInverse);
            uniforms.uAirSkyline.value = skyline;
            // How far out the camera is decides how wide a run of ground the air is laid over.
            uniforms.uAirSkim.value.set(...airSkimFor(uniforms.uAirCentre.value.length() / skyline - 1));
            // The lines of sight are walked to the top of all there is: the air, or its airglow if that stands higher.
            uniforms.uAirDepth.value = now.reach * skyline;
            uniforms.uAirThinning.value = thinning;
            // Straight up through all the air is 1 / thinning of ground air, and through all the haze that over
            // HAZE_LOW, so these lose the stated amounts over it.
            const air = AIR_AMOUNT * look.amount * thinning;
            uniforms.uAir.value.set(now.scatter[0], now.scatter[1], now.scatter[2]).multiplyScalar(air);
            uniforms.uAirHaze.value = HAZE_AMOUNT * look.amount * look.haze * thinning * HAZE_LOW;
            // The absorber is mixed through the air, so there is as much of it as there is air.
            uniforms.uAirAbsorb.value.set(now.taken[0], now.taken[1], now.taken[2]).multiplyScalar(air * look.absorb.amount);
            const glow = look.airglow;
            const lit = glow.strength > 0;
            uniforms.uAirGlow.value.set(now.shines[0], now.shines[1], now.shines[2]).multiplyScalar(lit ? glow.strength / skyline : 0);
            uniforms.uAirGlowAt.value.set(glow.height * skyline, lit ? 1 / (glow.thickness * skyline) : 0, glow.day);
        },
        set(skyline, look) {
            take(skyline, look);
            // The sphere drawn is the top of what is walked, so it follows the ground it stands on and how high that goes.
            sky.scale.setScalar(now.skyline * (1 + now.reach));
            uniforms.uAirLight.value.copy(options.light).multiplyScalar(look.glow);
            uniforms.uAirSunset.value = look.sunset;
        },
    };
}
