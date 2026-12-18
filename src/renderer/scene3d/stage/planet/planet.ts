// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A full planet for the stage, assembled from the vendored BAR planet renderer's materials and shells (vendor/,
// MIT; see vendor/SOURCE.md). The renderer draws one planet at the centre of its own scene; here the same parts
// become one object that the stage puts wherever a body is. Differences from the renderer:
//   - The planet keeps the renderer's units (radius 5) inside a group scaled so the top of its terrain is the body's
//     radius, so shots and clearances keep their meaning.
//   - It is turned so latitude and longitude match the rig's, and not tilted.
//   - The stage has one light and no tone mapping, so each planet scales that light to its own sun and ambient
//     settings and tone-maps itself inside its shaders.
//   - Clouds and pulses run on a clock that never stops, so a planet stays alive at rest.
//   - Terrain and clouds are raised less (TERRAIN_HEIGHT), as the campaign's shots come much closer than the
//     renderer's camera ever does; the shells come down with the ground.
//   - The light comes from wherever the stage says each frame, not from the planet's own sun settings.
//   - The air is the stage's own (atmosphere.ts), in place of the renderer's tinted shell and back glow. It takes
//     its colour, amount and sun from the planet's settings.
//   - Not drawn: gas plumes, rings and moons.

import * as THREE from "three";
import { BLACKOUT_MAX_RADIUS, DEFAULT_CONFIG, PLANET_RADIUS, blackoutRadius, createShaders } from "./vendor/config.js";
import { PLANET_EFFECTS } from "./vendor/effects.js";
import { plainPath } from "../../paths";
import { airChunk, makeAir } from "./atmosphere";
import { mainThreadDecoder } from "./decode";
import type { PlanetDecoder } from "./decode";
import { STRIP_PIXELS, closeStrips, stripTexture, stripsOf } from "./strips";
import type { Air } from "./atmosphere";
import { CLOUD_DETAIL, CLOUD_LAYER_TOP, cloudDepthAt, patchCloudDetail, patchCloudShadow, setCloudHeight, type CloudDetailHandles, type CloudShadowHandles } from "./cloudDetail";
import { shadeClouds, softenCloudLight } from "./cloudLight";
import { NOT_REGION_MESH, disposeRegion, loadRegion, patchRegion, regionFade, regionProgramKey } from "./region";
import type { RegionPatch } from "./region";
import { disposeDust, dustProgramKey, loadDust, patchDust } from "./dust";
import type { DustMap } from "./dust";
import { regionTuning } from "../../regionTuning";

/** The turn about the axis that puts the renderer's longitude 0 on the rig's (world +z). */
export const MESH_TURN = -Math.PI / 2;
/** Share of the renderer's own terrain and cloud height that is drawn; the normal map carries the fine relief. */
export const TERRAIN_HEIGHT = 0.25;
/**
 * Share of the specular shine kept. Any more and smooth dry ground bleaches to a pale patch where it faces between
 * the sun and the eye, which reads as fog lying on it.
 */
export const SHINE = 0.35;
/**
 * Share of the renderer's cloud speed that is kept. A planet's clouds are weather thousands of kilometres across: at
 * the renderer's speeds the home planet's go right round it in under six minutes, which from the close shots is a
 * race across the view. At this share they take about an hour and a half, a drift that shows only if watched.
 */
export const CLOUD_DRIFT = 0.06;
/**
 * No texture is loaded wider than this. A narrower source loads at its own size; a wider one is shrunk as it loads.
 * The close shots put the camera about a third of a radius above the ground, where a 4096-wide map is stretched over
 * two to three screen pixels for each of its own on a 2560-wide window. 8192 is the width the art is made at.
 */
export const TEXTURE_CAP = 8192;
// "cloudsNormal" is the relief of the cloud tops, made from the cloud map beforehand; optional.
// "cloudsDetail" is the small repeating picture the clouds are broken up with close up (see cloudDetail.ts); optional.
const SLOTS = ["diffuse", "displacement", "normal", "roughness", "emissive", "clouds", "cloudsNormal", "cloudsDetail"] as const;
type Slot = (typeof SLOTS)[number];
/** Slots holding colours; the others hold measurements and are not colour-converted. */
const COLOUR_SLOTS: Slot[] = ["diffuse", "emissive", "clouds"];
/**
 * Slots whose detail shows in the close shots, loaded up to the full cap. The others load up to half of it: the
 * height map is read once a vertex, and roughness and glow are soft. A full-width map costs about 180 MB on the
 * graphics card, a half-width one about 45 MB.
 */
/** Milliseconds of sending to the graphics card allowed in one frame before the rest waits for the next. */
const UPLOAD_BUDGET = 4;
const SHARP_SLOTS: Slot[] = ["diffuse", "normal", "clouds", "cloudsNormal"];

/** A planet's planet.json: the renderer's own format, with texture file names beside it. */
export interface PlanetData {
    name?: string;
    config?: Record<string, number | boolean>;
    textures?: Partial<Record<Slot, string>>;
    /** Folders under `regions/` holding finer patches of the surface; see region.ts. Only the first is used so far. */
    regions?: string[];
    /** Strength of a region's normal map; 1 is as its maker measured the ground. */
    regionNormalScale?: number;
    /** How many times as tall a region mesh's ground stands; in place of what the region itself asks for. */
    regionHeightScale?: number;
}

export type PlanetMaps = Record<Slot, THREE.Texture | null> & {
    /** A small copy of the height map for finding ground height; row 0 is the north pole. */
    heights: { data: Uint8ClampedArray; width: number; height: number } | null;
    /** A finer patch of the surface for the close shots, if the planet has one. */
    region?: RegionPatch | null;
    /** Wind-blown dust over the region's dry ground, if the region has a dust map; see dust.ts. */
    dust?: DustMap | null;
};

/** The stage's light as the planet's shaders see it, colours already multiplied by strength. */
export interface StageLight {
    /** Unit vector towards the light. */
    direction: THREE.Vector3;
    sun: THREE.Color;
    ambient: THREE.Color;
}

export interface FullPlanet {
    /** Centred on the body and already scaled; add it to the body's group. */
    object: THREE.Group;
    /** Distance from the body's centre to the ground at a place, in world units. */
    groundRadius(lat: number, lon: number): number;
    /** Once a frame, before drawing: a clock in seconds that never stops, the camera, the unit direction to the sun. */
    update(time: number, camera: THREE.Camera, sun: THREE.Vector3): void;
}

/** Free a planet's textures once its object has left the scene. */
export function disposeMaps(maps: PlanetMaps): void {
    for (const slot of SLOTS) {
        const texture = maps[slot];
        if (!texture) continue;
        (texture.image as { close?: () => void } | null)?.close?.();
        closeStrips(texture);
        texture.dispose();
        maps[slot] = null;
    }
    if (maps.region) {
        disposeRegion(maps.region);
        maps.region = null;
    }
    if (maps.dust) {
        disposeDust(maps.dust);
        maps.dust = null;
    }
}

interface Shader {
    uniforms: Record<string, THREE.IUniform>;
    vertexShader: string;
    fragmentShader: string;
}

/** Replace a piece of shader text, or throw: a silent miss would draw a wrong planet with no error. */
function swap(source: string, find: string, put: string): string {
    if (!source.includes(find)) throw new Error(`Planet shader: expected to find "${find}". The installed three or the vendored renderer has changed.`);
    return source.replace(find, () => put);
}

const TO_LINEAR = `
vec3 planetLinear(vec3 c) {
    c = max(c, vec3(0.0));
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}`;

// Added to the lit materials: scales for the stage's light, ACES tone mapping done in the shader, and a helper that
// turns the renderer's display-value glows into whatever the current target expects (screen or the off-screen
// picture used during faster-than-light).
const LOOK = `
uniform vec3 uSunScale;
uniform vec3 uAmbientScale;
#ifndef TONE_MAPPING
#include <tonemapping_pars_fragment>
#endif
${TO_LINEAR}
vec3 planetShown(vec3 c) { return linearToOutputTexel(vec4(planetLinear(c), 1.0)).rgb; }`;

/** A planet's air and how finely the things under it walk their lines of sight through it. */
export type AirOver = { air: Pick<Air, "uniforms">; steps: number } | null;

// Before the colour is tone-mapped: what the eye gets is the surface dimmed by the air in front of it, plus the
// light that air scatters. Only where the line of sight skims the ground; elsewhere the surface is left as it is.
const UNDER_AIR = `{
    vec3 airEye = normalize(-vViewPosition);
    vec3 airSpot = -vViewPosition - uAirCentre;
    float airShown = airSkim(airEye, airSpot);
    if (airShown > 0.0) {
        // The air is measured up from this very spot, so it lies over high ground as it does over low.
        vec3 airKept;
        vec3 airAdded = airLight(airEye, length(vViewPosition), length(airSpot), airKept);
        gl_FragColor.rgb = gl_FragColor.rgb * mix(vec3(1.0), airKept, airShown) + airAdded * airShown;
    }
}
`;

function ownLook(shader: Shader, scale: { sun: THREE.Color; ambient: THREE.Color }, over: AirOver = null): void {
    shader.uniforms.uSunScale = { value: scale.sun };
    shader.uniforms.uAmbientScale = { value: scale.ambient };
    if (over) Object.assign(shader.uniforms, over.air.uniforms);
    let fragment = shader.fragmentShader;
    fragment = swap(fragment, "#include <common>", `#include <common>\n${LOOK}${over ? airChunk(over.steps) : ""}`);
    fragment = swap(fragment, "#include <tonemapping_fragment>", `${over ? UNDER_AIR : ""}gl_FragColor.rgb = ACESFilmicToneMapping( gl_FragColor.rgb );`);
    shader.fragmentShader = fragment;
}

/** The surface: the renderer's patch, then the stage's light scaled to this planet's settings. */
export function patchSurface(
    shader: Shader,
    config: Record<string, unknown>,
    shaders: Record<string, string>,
    maps: Pick<PlanetMaps, "clouds" | "displacement">,
    quality: { shadows: boolean },
    scale: { sun: THREE.Color; ambient: THREE.Color },
    seed: number,
    over: AirOver = null
): Record<string, THREE.IUniform> {
    const uniforms = PLANET_EFFECTS.modifyPlanetShader(shader, config, shaders, maps.clouds, maps.displacement, quality);
    // Fixed rather than random, so a planet always looks the same.
    uniforms.uStormSeed.value = seed;
    // The renderer brightens the ground towards the planet's edge to stand in for air. Real air does that itself.
    if (over) uniforms.uSurfaceGlowIntensity.value = 0;
    ownLook(shader, scale, over);
    let fragment = shader.fragmentShader;
    fragment = swap(fragment, "reflectedLight.directDiffuse *= shadowMask;", "reflectedLight.directDiffuse *= shadowMask * uSunScale;");
    fragment = swap(fragment, "reflectedLight.directSpecular *= shadowMask;", `reflectedLight.directSpecular *= shadowMask * uSunScale * ${SHINE.toFixed(3)};`);
    fragment = swap(fragment, "reflectedLight.indirectDiffuse *= moonShadowC;", "reflectedLight.indirectDiffuse *= moonShadowC * uAmbientScale;");
    fragment = swap(fragment, "gl_FragColor.rgb += surfaceGlow;", "gl_FragColor.rgb += planetShown(surfaceGlow);");
    fragment = swap(fragment, "gl_FragColor.rgb += flash * flashColor * uLightningIntensity * totalMask;", "gl_FragColor.rgb += planetShown(flash * flashColor * uLightningIntensity * totalMask);");
    shader.fragmentShader = fragment;
    return uniforms;
}

/** The cloud layer, lit like the surface. */
export function patchClouds(shader: Shader, scale: { sun: THREE.Color; ambient: THREE.Color }, over: AirOver = null): void {
    ownLook(shader, scale, over);
    shader.fragmentShader = swap(
        shader.fragmentShader,
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>\nreflectedLight.directDiffuse *= uSunScale;\nreflectedLight.directSpecular *= uSunScale * ${SHINE.toFixed(3)};\nreflectedLight.indirectDiffuse *= uAmbientScale;`
    );
}

/**
 * The shells write display values directly. Converting them to linear and back through three's own output
 * conversion leaves them unchanged on screen and right in the off-screen picture.
 */
export function showShell(material: THREE.ShaderMaterial): void {
    const end = material.fragmentShader.lastIndexOf("}");
    if (end < 0) throw new Error("Planet shader: a shell's fragment shader has no closing brace.");
    material.fragmentShader = `${TO_LINEAR}\n${material.fragmentShader.slice(0, end)}\ngl_FragColor.rgb = planetLinear(gl_FragColor.rgb);\n#include <colorspace_fragment>\n}`;
}

/**
 * The emissive shell projects through 32-bit world positions, which shake visibly for a body far from the origin.
 * Projecting through the model-view matrix keeps it steady.
 */
export function steadyShell(material: THREE.ShaderMaterial): void {
    material.vertexShader = swap(material.vertexShader, "gl_Position = projectionMatrix * viewMatrix * worldPos;", "gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);");
}

/** Detail by processor count, as the renderer chooses it. Only the top tier loads textures at the full cap. */
function qualityTier(): { segments: number; shadows: boolean; textures: number; airSteps: number } {
    const cores = globalThis.navigator?.hardwareConcurrency ?? 4;
    if (cores <= 4) return { segments: 48, shadows: false, textures: TEXTURE_CAP / 2, airSteps: 8 };
    return cores >= 8 ? { segments: 256, shadows: true, textures: TEXTURE_CAP, airSteps: 24 } : { segments: 64, shadows: true, textures: TEXTURE_CAP / 2, airSteps: 14 };
}

/** The widest a texture may load on this machine: its tier's width, within what the graphics card takes. */
export function textureCap(cardLimit: number): number {
    return Math.min(qualityTier().textures, cardLimit);
}

function seedFrom(text: string): number {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return ((h >>> 0) % 100000) / 1000;
}

/** Channel-by-channel ratio: how much to scale the stage's light to get the planet's. */
function ratio(wanted: THREE.Color, have: THREE.Color): THREE.Color {
    return new THREE.Color(wanted.r / Math.max(have.r, 1e-4), wanted.g / Math.max(have.g, 1e-4), wanted.b / Math.max(have.b, 1e-4));
}

/** Build a body's full planet from its data and loaded textures. */
export function buildPlanet(body: { id: string; radius: number }, data: PlanetData, maps: PlanetMaps, light: StageLight): FullPlanet {
    const config = { ...DEFAULT_CONFIG, ...(data.config ?? {}) } as Record<string, number>;
    const shaders = createShaders(config);
    const quality = qualityTier();
    const seed = seedFrom(body.id);
    const scale = {
        sun: ratio(new THREE.Color(config.SunColor).multiplyScalar(config.SunStrength), light.sun),
        ambient: ratio(new THREE.Color(config.AmbientColor).multiplyScalar(config.AmbientStrength), light.ambient),
    };
    // The shaders treat the sun as a far point and use only its direction.
    const sunPosition = light.direction.clone().normalize().multiplyScalar(128);

    // Ground runs from `bias` to `bias + relief` above the renderer's radius.
    const bias = maps.displacement ? Number(config.DisplacementBias) : 0;
    const fullRelief = maps.displacement ? Math.max(0, Number(config.DisplacementScale)) : 0;
    const relief = fullRelief * TERRAIN_HEIGHT;
    // A shell's radius with the terrain lowered: one inside the terrain's range keeps its share of the way up, one
    // above it keeps its height above the top.
    const bottom = PLANET_RADIUS + bias;
    const lowered = (radius: number): number => {
        if (fullRelief <= 0 || radius <= bottom) return radius;
        return radius >= bottom + fullRelief ? radius - (fullRelief - relief) : bottom + (radius - bottom) * TERRAIN_HEIGHT;
    };
    const top = Math.max(1, PLANET_RADIUS + bias + Math.max(0, relief));
    const unit = body.radius / top;
    const object = new THREE.Group();
    object.scale.setScalar(unit);

    // Ground at the middle of the terrain's range is taken as what stands along the planet's edge.
    const air =
        config.AtmosphereOpacity > 0
            ? makeAir({
                  skyline: bottom + relief / 2,
                  colour: config.AtmosphereDeep,
                  amount: config.AtmosphereOpacity / Number(DEFAULT_CONFIG.AtmosphereOpacity),
                  light: new THREE.Color(config.SunColor).multiplyScalar(config.SunStrength),
                  steps: quality.airSteps,
              })
            : null;
    // The way to the ground is short and the air only thickens along it, so half the sky's steps do.
    const over: AirOver = air ? { air, steps: Math.ceil(quality.airSteps / 2) } : null;

    const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, color: maps.diffuse ? 0xffffff : 0x888888, side: THREE.DoubleSide, emissive: config.EmissiveColor });
    if (maps.diffuse) material.map = maps.diffuse;
    if (maps.displacement) {
        material.displacementMap = maps.displacement;
        material.displacementScale = relief;
        material.displacementBias = bias;
    }
    if (maps.normal) {
        material.normalMap = maps.normal;
        material.normalScale.set(config.NormalScale, config.NormalScale);
    }
    if (maps.roughness) material.roughnessMap = maps.roughness;
    if (maps.emissive) {
        material.emissiveMap = maps.emissive;
        material.emissiveIntensity = config.EmissiveIntensity;
    } else {
        // Without a map the emissive colour would light the whole planet.
        material.emissive.setHex(0x000000);
    }
    let surface: Record<string, THREE.IUniform> | null = null;
    // The detailed clouds' shadows: their uniforms exist once the surface's shader is built.
    let cloudShadow: CloudShadowHandles | null = null;
    const sunInPlanet = new THREE.Vector3();
    const planetTurn = new THREE.Quaternion();
    const region = maps.region ?? null;
    let regionShown: THREE.IUniform<number> | null = null;
    let regionMeshShown: THREE.IUniform<number> | null = null;
    let regionHeightScale: THREE.IUniform<number> | null = null;
    material.onBeforeCompile = (shader) => {
        surface = patchSurface(shader, config, shaders, maps, quality, scale, seed, over);
        surface.sunPosition.value.copy(sunPosition);
        if (region) ({ fade: regionShown, meshShown: regionMeshShown, heightScale: regionHeightScale } = patchRegion(shader, region, data.regionNormalScale ?? 1));
        if (region && maps.dust) patchDust(shader, region, maps.dust);
        // Clouds drawn with detail cast the shadows of what is drawn: see cloudDetail.ts.
        if (maps.clouds && maps.cloudsDetail) cloudShadow = patchCloudShadow(shader, maps.cloudsDetail);
    };
    // A surface with a region, or with detailed clouds' shadows, is a different program from one without; three
    // must not hand one the other's.
    const shadowKey = maps.clouds && maps.cloudsDetail ? "-cloud-shadow" : "";
    if (region) material.customProgramCacheKey = () => regionProgramKey(region) + dustProgramKey(maps.dust) + shadowKey;
    else if (shadowKey) material.customProgramCacheKey = () => `planet${shadowKey}`;
    const centre = new THREE.Vector3();
    const planet = new THREE.Mesh(new THREE.SphereGeometry(PLANET_RADIUS, quality.segments, quality.segments), material);
    planet.rotation.y = MESH_TURN;
    planet.renderOrder = 0;
    object.add(planet);

    // A region that came with its own fine mesh: drawn with the planet's own material, so it is lit, shadowed and
    // fogged as the ball is, and raised by its own heights where the ball is raised by the planet's height map.
    // The shader leaves the ball out underneath it and tells the two apart by this attribute.
    let regionMesh: THREE.Mesh | null = null;
    // How tall its ground stands: the planet's own say, else the region's. The scene camera panel can override it.
    const packHeightScale = Number.isFinite(data.regionHeightScale) ? Math.max(0, Number(data.regionHeightScale)) : (region?.heightScale ?? 1);
    if (region?.mesh) {
        regionTuning.fromPack = packHeightScale;
        const ballVertices = planet.geometry.attributes.position.count;
        planet.geometry.setAttribute("regionHeight", new THREE.BufferAttribute(new Float32Array(ballVertices).fill(NOT_REGION_MESH), 1));
        planet.geometry.setAttribute("regionRise", new THREE.BufferAttribute(new Float32Array(ballVertices * 2), 2));
        regionMesh = new THREE.Mesh(region.mesh, material);
        regionMesh.frustumCulled = false;
        planet.add(regionMesh);
    }

    // A black ball under the lowest ground hides seams in the displaced surface.
    const blackout = new THREE.Mesh(new THREE.SphereGeometry(BLACKOUT_MAX_RADIUS, 64, 64), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    blackout.scale.setScalar(blackoutRadius(config) / BLACKOUT_MAX_RADIUS);
    planet.add(blackout);

    let emissiveShell: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> | null = null;
    if (maps.emissive) {
        emissiveShell = PLANET_EFFECTS.createEmissiveShell(config, shaders, maps.emissive);
        steadyShell(emissiveShell.material);
        showShell(emissiveShell.material);
        emissiveShell.scale.setScalar(lowered(PLANET_RADIUS * (config.EmissiveScale || 1)) / PLANET_RADIUS);
        planet.add(emissiveShell);
    }

    let clouds: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial> | null = null;
    // The cloud detail's uniforms exist once the cloud shader is built, on its first draw.
    let cloudDetail: CloudDetailHandles | null = null;
    if (maps.clouds) {
        const cloudMaterial = new THREE.MeshStandardMaterial({
            map: maps.clouds,
            alphaMap: config.CloudsUseAlphaMap ? maps.clouds : null,
            color: config.CloudsColor,
            transparent: true,
            opacity: config.CloudsOpacity,
            side: THREE.DoubleSide,
            // A layer with detail is given real depth in its shader (see cloudDetail.ts) and must itself be a plain
            // ball. Without, the sheet is lumped by its own map, which is all the height it has.
            displacementMap: maps.cloudsDetail ? null : maps.clouds,
            displacementScale: config.CloudsDisplacement * TERRAIN_HEIGHT,
            // With a relief map of the cloud tops, that lights them. Without one, the renderer's bump from the cloud
            // map itself, which does nothing for a map that keeps its cloud in its transparency.
            bumpMap: maps.cloudsNormal ? null : maps.clouds,
            bumpScale: config.CloudsBumpScale,
            normalMap: maps.cloudsNormal,
            roughness: 1,
            metalness: 0,
            depthWrite: false,
        });
        if (maps.cloudsNormal) cloudMaterial.normalScale.setScalar(Number(config.CloudsNormalScale ?? 1));
        const cloudRelief = !!maps.cloudsNormal;
        const cloudsDetail = maps.cloudsDetail;
        // A layer with detail has depth, and what is drawn is its top: see cloudDetail.ts.
        const cloudsRadius = lowered(config.CloudsSize) * (cloudsDetail ? CLOUD_LAYER_TOP : 1);
        cloudMaterial.onBeforeCompile = (shader) => {
            patchClouds(shader, scale, over);
            if (cloudRelief) {
                shadeClouds(shader);
                softenCloudLight(shader);
            }
            if (cloudsDetail) {
                // The ground the layer stands on, in the layer's own space.
                const under = maps.displacement ? { heights: maps.displacement, bottom: (PLANET_RADIUS + bias) / cloudsRadius, relief: relief / cloudsRadius } : null;
                cloudDetail = patchCloudDetail(shader, cloudsDetail, maps.clouds, under);
            }
        };
        // A cloud layer with detail is a different program from one without.
        cloudMaterial.customProgramCacheKey = () => `planet-clouds${cloudRelief ? "-relief" : ""}${cloudsDetail ? "-detail" : ""}`;
        clouds = new THREE.Mesh(new THREE.SphereGeometry(1, quality.segments, quality.segments), cloudMaterial);
        clouds.frustumCulled = false;
        clouds.scale.setScalar(cloudsRadius);
        clouds.renderOrder = 1;
        planet.add(clouds);
    }

    if (air) planet.add(air.sky);

    const heights = maps.heights;
    return {
        object,
        groundRadius(lat, lon) {
            if (!heights) return body.radius;
            const u = ((((lon + 180) / 360) % 1) + 1) % 1;
            const v = Math.min(1, Math.max(0, (lat + 90) / 180));
            const x = Math.min(heights.width - 1, Math.floor(u * heights.width));
            const y = Math.min(heights.height - 1, Math.floor((1 - v) * heights.height));
            const height = heights.data[(y * heights.width + x) * 4] / 255;
            return (PLANET_RADIUS + bias + relief * height) * unit;
        },
        update(time, camera, sun) {
            sunPosition.copy(sun).normalize().multiplyScalar(128);
            air?.update(camera, sun);

            // The renderer's speeds are per frame at 60 frames a second.
            const frames = time * 60;
            if (emissiveShell) {
                emissiveShell.material.uniforms.uTime.value = time;
                emissiveShell.material.uniforms.cameraPosition.value.copy(camera.position);
                emissiveShell.rotation.set(config.EmissiveShellRotateX * frames, config.EmissiveShellRotateY * frames, config.EmissiveShellRotateZ * frames);
            }
            // The scene camera panel can take the clouds away, and with them their shadows and storms, to see the ground.
            const cloudy = !!clouds && regionTuning.clouds;
            if (clouds) {
                clouds.visible = cloudy;
                clouds.rotation.y = config.CloudsSpeed * frames * CLOUD_DRIFT;
                if (cloudDetail) {
                    // The scene camera panel can switch the detail off, to compare.
                    cloudDetail.look.value.z = regionTuning.cloudDetail ? CLOUD_DETAIL.strength : 0;
                    // The layer has depth in the close shots: the eye, in the layer's own space, and how close it is.
                    clouds.worldToLocal(cloudDetail.eye.value.copy(camera.position));
                    // And the way to the sun, in that space: cloud shades itself.
                    cloudDetail.sun.value.copy(sun).normalize().applyQuaternion(clouds.getWorldQuaternion(planetTurn).invert());
                    cloudDetail.ground.value.z = clouds.rotation.y / (Math.PI * 2);
                    // How tall the layer is can be set from the scene camera panel while it is on show.
                    clouds.scale.setScalar(setCloudHeight(cloudDetail, regionTuning.cloudHeight ?? CLOUD_DETAIL.slab.deep, lowered(config.CloudsSize), PLANET_RADIUS + bias, relief));
                    cloudDetail.slab.value.w = regionTuning.cloudDetail ? cloudDepthAt(camera.position.distanceTo(object.getWorldPosition(centre)) / body.radius) : 0;
                }
            }
            if (cloudShadow && clouds) {
                // The shadows follow the clouds as drawn: the same strength, how far the layer has turned, and the
                // way to the sun in the planet's own space, with how high the middle of the layer is.
                const height = regionTuning.cloudHeight ?? CLOUD_DETAIL.slab.deep;
                sunInPlanet.copy(sun).normalize().applyQuaternion(planet.getWorldQuaternion(planetTurn).invert());
                cloudShadow.sun.value.set(sunInPlanet.x, sunInPlanet.y, sunInPlanet.z, height / 2);
                cloudShadow.turn.value = clouds.rotation.y;
                cloudShadow.look.value.z = regionTuning.cloudDetail ? CLOUD_DETAIL.strength : 0;
            }
            // The surface's uniforms exist once its shader is built, on its first draw.
            if (surface) {
                surface.sunPosition.value.copy(sunPosition);
                surface.time.value = time;
                surface.uCloudOffset.value = clouds ? clouds.rotation.y / (Math.PI * 2) : 0;
                surface.uLightningIntensity.value = config.LightningIntensity;
                surface.uEnableStorms.value = config.EnableStorms && cloudy ? 1 : 0;
                surface.uEnableShadows.value = quality.shadows && (cloudy || !clouds) ? 1 : 0;
            }
            // The finer patch fades out as the camera pulls back to where the whole-planet map is fine enough.
            if (regionShown) regionShown.value = regionFade(camera.position.distanceTo(object.getWorldPosition(centre)) / body.radius);
            // From where the patch no longer shows, its mesh is not drawn either, and the ball is drawn whole.
            if (regionMesh && regionShown) {
                regionMesh.visible = regionShown.value > 0;
                if (regionMeshShown) regionMeshShown.value = regionMesh.visible ? 1 : 0;
                if (regionHeightScale) regionHeightScale.value = regionTuning.heightScale ?? packHeightScale;
            }
        },
    };
}

/** What uploadMaps() needs of the graphics card. */
export interface MapCard {
    /** Send a whole texture at once. */
    whole(texture: THREE.Texture): void;
    /** Make room for a texture that is then sent in strips. */
    room(texture: THREE.Texture): void;
    /** Send one strip to its place, `y` rows up. `last` is the texture's final strip, after which its mipmaps are made. */
    strip(texture: THREE.Texture, bitmap: ImageBitmap, y: number, last: boolean): void;
}

/**
 * Hand a planet's textures to the graphics card before the planet is built and drawn, a little each frame: strips
 * are sent until UPLOAD_BUDGET is used up, then the rest waits on `next` (the stage waits a frame). Each strip's
 * picture is closed as soon as it is sent, so a planet's images are not also held in ordinary memory once they are
 * on the card. Maps let go of meanwhile are skipped.
 */
export async function uploadMaps(maps: PlanetMaps, card: MapCard, next: () => Promise<unknown>): Promise<void> {
    let spent = 0;
    for (const texture of [...SLOTS.map((slot) => maps[slot]), maps.region?.texture, maps.region?.colour, maps.dust?.texture]) {
        if (!texture) continue;
        const strips = stripsOf(texture);
        if (!strips) {
            // A picture that came whole goes whole, in a frame of its own.
            card.whole(texture);
            spent = 0;
            await next();
            continue;
        }
        card.room(texture);
        while (strips.length > 0) {
            const since = performance.now();
            const strip = strips.shift()!;
            card.strip(texture, strip.bitmap, strip.y, strips.length === 0);
            strip.bitmap.close();
            spent += performance.now() - since;
            if (spent >= UPLOAD_BUDGET) {
                spent = 0;
                await next();
            }
        }
        delete texture.userData.strips;
    }
}

/**
 * Load a planet's data and textures from `<base><id>/`. Its images are fetched here and decoded all at once by
 * `decoder`, off the main thread (see decode.ts), each file once. `cap` is the widest any of them may be; see
 * SHARP_SLOTS for which get all of it. What comes back is not yet on the graphics card: see uploadMaps().
 */
export async function loadPlanet(base: string, id: string, cap = TEXTURE_CAP, anisotropy = 4, decoder: PlanetDecoder = mainThreadDecoder): Promise<{ data: PlanetData; maps: PlanetMaps }> {
    if (!plainPath(id)) throw new Error(`Planet id "${id}" is not a plain name`);
    const folder = `${base}${id}/`;
    // In development the planet's files are worked on while the client runs: never an earlier copy from the cache.
    const fresh: RequestInit = import.meta.env.DEV ? { cache: "no-store" } : {};
    const response = await fetch(`${folder}planet.json`, fresh);
    if (!response.ok) throw new Error(`No planet data at ${folder}planet.json`);
    const data = (await response.json()) as PlanetData;
    const maps: PlanetMaps = { diffuse: null, displacement: null, normal: null, roughness: null, emissive: null, clouds: null, cloudsNormal: null, cloudsDetail: null, heights: null };
    const read = await Promise.allSettled(
        SLOTS.map(async (slot) => {
            const name = data.textures?.[slot];
            if (!name) return;
            // Only a file beside planet.json is loaded, never a path elsewhere.
            if (!plainPath(name) || name.includes("/")) {
                console.warn(`Planet texture "${name}" for ${slot} is not a plain file name, so it was not loaded.`);
                return;
            }
            const file = await fetch(folder + name, fresh);
            if (!file.ok) {
                console.warn(`No planet texture at ${folder}${name}.`);
                return;
            }
            const decoded = await decoder.decode(await file.blob(), {
                limit: SHARP_SLOTS.includes(slot) ? cap : cap / 2,
                stripPixels: STRIP_PIXELS,
                // The ground's height is read from a small copy of the height map, made from the same decode.
                heights: slot === "displacement" ? [1024, 512] : undefined,
            });
            maps[slot] = stripTexture(decoded, {
                colorSpace: COLOUR_SLOTS.includes(slot) ? THREE.SRGBColorSpace : THREE.NoColorSpace,
                wrapS: THREE.RepeatWrapping,
                anisotropy,
            });
            // The detail picture repeats both ways; the planet's own maps only go round.
            if (slot === "cloudsDetail") maps[slot]!.wrapT = THREE.RepeatWrapping;
            if (decoded.heights) maps.heights = decoded.heights;
        })
    );
    const failed = read.find((result): result is PromiseRejectedResult => result.status === "rejected");
    if (failed) {
        // The others were read, and hold their pictures until let go of.
        disposeMaps(maps);
        throw failed.reason;
    }
    const regionName = data.regions?.[0];
    if (regionName) {
        // A region is an extra: if it cannot be read (its images are large, and decoding can fail when memory is
        // short), the planet is shown without it rather than not at all.
        try {
            maps.region = await loadRegion(folder, regionName, anisotropy, PLANET_RADIUS, decoder);
            // Dust is an extra on the region: null, and the region shown without it, if it has none or it cannot be read.
            if (maps.region) maps.dust = await loadDust(folder, regionName, maps.region, anisotropy, decoder);
        } catch (error) {
            console.warn(`The planet region "${regionName}" for ${id} could not be loaded; the planet is shown without it.`, error);
        }
    }
    return { data, maps };
}
