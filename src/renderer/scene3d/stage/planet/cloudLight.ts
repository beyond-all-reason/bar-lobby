// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// How clouds with a relief map are shaded and take the sun. A relief map (the "cloudsNormal" texture, made from the
// cloud map beforehand) gives the cloud tops lumps that face towards and away from the sun, and
// carries in its transparency a shading of its own for the cloud (see shadeClouds). Lit like rock, the
// sides that face away go nearly black, which cloud never does: light scatters through it, so its shaded side is
// only dimmer. Here the sun's light is wrapped round each lump: full where it faces the sun, fading to nothing
// only some way past side-on.

import * as THREE from "three";

/** How far past side-on a cloud's surface still takes sunlight: 0 lights it like rock, 1 lights it right round. */
export const CLOUD_WRAP = 0.6;
/**
 * The relief map is only trusted where the cloud is thick: from this thickness (the cloud map's own, 0..1) its
 * shading and its lumps fade in, and by the second they are whole. In thin cloud the relief map has nothing real
 * to go on, and what it holds there is hard-edged grey speckle and wild slopes, which close up show as dark
 * squares all over every small cloud.
 */
export const CLOUD_RELIEF_FROM = [0.35, 0.75] as const;
/** Left where the relief has been calmed, for a later patch that adds lumps of its own to go after. */
export const CLOUD_RELIEF_CALMED = "/*cloud-relief-calmed*/";

interface Shader {
    fragmentShader: string;
}

// three's own line, in the piece that works out the sun's light on a surface.
const FACING = "float dotNL = saturate( dot( geometryNormal, directLight.direction ) );";
const LIGHTS = "#include <lights_physical_pars_fragment>";

// three's own piece that reads the cloud's colour map.
const COLOUR = "#include <map_fragment>";
// three's own piece that turns the surface by its normal map.
const SLOPES = "#include <normal_fragment_maps>";

/**
 * Take the shading the relief map carries in its transparency and paint the cloud with it. That shading does not
 * depend on the sun (creases between puffs darker than crowns, thin cloud greyer than thick), so it is what still
 * reads as lumpy cloud from far away, where lit relief alone is too fine to see. A relief map with no transparency
 * of its own reads as full brightness everywhere and changes nothing.
 */
export function shadeClouds(shader: Shader): void {
    if (!shader.fragmentShader.includes(COLOUR)) throw new Error(`Cloud shader: expected to find "${COLOUR}". The installed three has changed.`);
    const trusted = `smoothstep( ${CLOUD_RELIEF_FROM[0].toFixed(3)}, ${CLOUD_RELIEF_FROM[1].toFixed(3)}, sampledDiffuseColor.a )`;
    shader.fragmentShader = shader.fragmentShader.replace(
        COLOUR,
        () => `${COLOUR}\n#if defined( USE_NORMALMAP ) && defined( USE_MAP )\ndiffuseColor.rgb *= mix( 1.0, texture2D( normalMap, vNormalMapUv ).a, ${trusted} );\n#endif`
    );
    // And its lumps likewise: in thin cloud the surface is the layer's own smooth one.
    if (!shader.fragmentShader.includes(SLOPES)) throw new Error(`Cloud shader: expected to find "${SLOPES}". The installed three has changed.`);
    shader.fragmentShader = shader.fragmentShader.replace(
        SLOPES,
        () => `${SLOPES}\n#if defined( USE_NORMALMAP ) && defined( USE_MAP )\nnormal = normalize( mix( nonPerturbedNormal, normal, ${trusted} ) );\n#endif\n${CLOUD_RELIEF_CALMED}`
    );
}

/** Soften the sun's light on a cloud layer's shader. Call after its other patches. */
export function softenCloudLight(shader: Shader, wrap = CLOUD_WRAP): void {
    const chunk = THREE.ShaderChunk.lights_physical_pars_fragment;
    if (!chunk.includes(FACING) || !shader.fragmentShader.includes(LIGHTS)) {
        throw new Error(`Cloud shader: expected to find "${FACING}" in three's lighting. The installed three has changed.`);
    }
    const soft = `float dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + ${wrap.toFixed(3)} ) / ${(1 + wrap).toFixed(3)} );`;
    shader.fragmentShader = shader.fragmentShader.replace(LIGHTS, () => chunk.replace(FACING, () => soft));
}

/**
 * Where the cloud layer itself turns from the sun, its light goes, as the ground's does. The light wrapped round a
 * lump (softenCloudLight) and the lumps of the relief map only say how a bit of cloud faces the sun on the layer;
 * neither knows that the planet is between it and the sun on the night side. Without this the clouds past the
 * terminator kept over a third of full sunlight, so with the sun behind the planet they glowed white on black
 * ground. Measured on the layer's smooth surface, from slightly past side-on, as the ground's terminator is, so
 * cloud catches the last of the light a little after the ground under it has lost it.
 */
export const CLOUD_TERMINATOR = [-0.12, 0.08] as const;
/**
 * The share of the ambient light a cloud keeps on the night side. Ambient stands for the sky's light, which the
 * night side has little of; a white cloud under the full amount stood out pale grey over ground that took the same
 * light dark. This leaves night cloud about as dark as the ground under it.
 */
export const CLOUD_NIGHT_AMBIENT = 0.3;

// three's own piece that ends the working out of the lights.
const LIGHTS_END = "#include <lights_fragment_end>";

/**
 * The same for clouds drawn plainly, close up, where it can be seen which cloud the sun could still reach. A cloud
 * some kilometres up sees the sun until it is two or three degrees under the horizon, and the last of its light comes
 * a long way through the air: it is weak, and warm. So this starts later than CLOUD_TERMINATOR, takes longer to come
 * to full light, and the light at its start has this colour. With the other, a cloud with the sun three degrees down
 * was as bright as one with the sun up.
 */
export const PLAIN_CLOUD_TERMINATOR = [-0.045, 0.11] as const;
export const PLAIN_CLOUD_SUNSET = [1, 0.6, 0.36] as const;
/** And the share of the ambient it keeps at night: at the usual share it hung over the dark as a patch of the sky's colour. */
export const PLAIN_CLOUD_NIGHT_AMBIENT = 0.05;

/** Take the sun, and most of the ambient, off a cloud layer's night side; `plain` for clouds drawn plainly. */
export function darkenCloudNight(shader: Shader, plain = false): void {
    if (!shader.fragmentShader.includes(LIGHTS_END)) throw new Error(`Cloud shader: expected to find "${LIGHTS_END}". The installed three has changed.`);
    // The layer's outward surface: three turns the normal of a face seen from behind towards the eye, and the
    // layer is drawn from both sides.
    const [from, to] = plain ? PLAIN_CLOUD_TERMINATOR : CLOUD_TERMINATOR;
    const warm = plain ? `\n    reflectedLight.directDiffuse *= mix( vec3( ${PLAIN_CLOUD_SUNSET.map((part) => part.toFixed(3)).join(", ")} ), vec3( 1.0 ), cloudDay );` : "";
    const day = `smoothstep( ${from.toFixed(3)}, ${to.toFixed(3)}, dot( nonPerturbedNormal * faceDirection, directionalLights[ 0 ].direction ) )`;
    shader.fragmentShader = shader.fragmentShader.replace(
        LIGHTS_END,
        () =>
            `${LIGHTS_END}\n#if NUM_DIR_LIGHTS > 0\n{\n    float cloudDay = ${day};\n    reflectedLight.directDiffuse *= cloudDay;${warm}\n    reflectedLight.directSpecular *= cloudDay;\n    reflectedLight.indirectDiffuse *= mix( ${(plain ? PLAIN_CLOUD_NIGHT_AMBIENT : CLOUD_NIGHT_AMBIENT).toFixed(3)}, 1.0, cloudDay );\n}\n#endif`
    );
}
