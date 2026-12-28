// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// What can be checked of the full planets without a GPU: that the shader text the vendored renderer and planet.ts
// rewrite is there in the installed three, that each rewrite took, and that the planet's map lines up with the rig.
// Whether the shaders compile and look right can only be seen on screen.

import { readFileSync } from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { siteDirection, siteFrame } from "@renderer/scene3d/rig";
import { SUN_HEIGHT, placeSun, swingSun, wantedPlanets } from "@renderer/scene3d/stage/planet/choose";
import { CLOUD_DRIFT, CLOUD_LEAD, MESH_TURN, cloudLead, cloudTurn, disposeMaps, loadPlanet, patchClouds, patchSurface, showShell, steadyShell } from "@renderer/scene3d/stage/planet/planet";
import { DEFAULT_CONFIG, createShaders } from "@renderer/scene3d/stage/planet/vendor/config.js";
import { PLANET_EFFECTS } from "@renderer/scene3d/stage/planet/vendor/effects.js";
import type { Vec3 } from "@renderer/scene3d/rig";
import type { PlanetDecoder } from "@renderer/scene3d/stage/planet/decode";

const standard = () => ({ uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader });
const light = { sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) };
const config = { ...DEFAULT_CONFIG };
const shaders = createShaders(config);

describe("full planet shaders", () => {
    it("finds in the installed three every built-in piece the vendored renderer replaces", () => {
        const source = readFileSync(path.resolve(__dirname, "../../../../src/renderer/scene3d/stage/planet/vendor/effects.js"), "utf8");
        const wanted = [...source.matchAll(/(vertexShader|fragmentShader)\.replace\(\s*['"](#include <[a-z_]+>)['"]/g)].map((m) => [m[1], m[2]] as const);
        // The scan finding nothing would make the check pass trivially.
        expect(wanted.length).toBeGreaterThanOrEqual(11);
        for (const [stage, piece] of wanted) {
            const text = stage === "vertexShader" ? THREE.ShaderLib.standard.vertexShader : THREE.ShaderLib.standard.fragmentShader;
            expect(text, `three r${THREE.REVISION} ${stage}`).toContain(piece);
        }
    });

    it("rewrites the surface to take the stage's light and tone-map itself", () => {
        const shader = standard();
        const uniforms = patchSurface(shader, config, shaders, { clouds: null, displacement: null }, { shadows: true }, light, 12.5);

        expect(uniforms.uStormSeed.value).toBe(12.5);
        expect(shader.fragmentShader).toContain("ACESFilmicToneMapping( gl_FragColor.rgb )");
        expect(shader.fragmentShader).not.toContain("#include <tonemapping_fragment>");
        expect(shader.fragmentShader).toContain("shadowMask * uSunScale");
        expect(shader.fragmentShader).toContain("moonShadowC * uAmbientScale");
        expect(shader.fragmentShader).toContain("planetShown(surfaceGlow)");
        for (const piece of ["map_fragment", "normal_fragment_maps", "roughnessmap_fragment", "emissivemap_fragment"]) expect(shader.fragmentShader).not.toContain(`#include <${piece}>`);
    });

    it("rewrites the clouds, and throws when the text it expects is missing", () => {
        const shader = standard();
        patchClouds(shader, light);
        expect(shader.fragmentShader).toContain("reflectedLight.directDiffuse *= uSunScale;");

        const broken = standard();
        broken.fragmentShader = broken.fragmentShader.replace("#include <tonemapping_fragment>", "");
        expect(() => patchClouds(broken, light)).toThrow(/expected to find/);
    });

    it("converts the shells for any target and projects the emissive shell steadily", () => {
        const atmosphere = PLANET_EFFECTS.createAtmosphere(new THREE.Object3D(), config, shaders, { segments: 8 });
        const glow = PLANET_EFFECTS.createGlow(null, config, shaders);
        const shell = PLANET_EFFECTS.createEmissiveShell(config, shaders, null);
        for (const mesh of [atmosphere, glow, shell]) {
            showShell(mesh.material);
            expect(mesh.material.fragmentShader).toMatch(/planetLinear\(gl_FragColor\.rgb\);\n#include <colorspace_fragment>\n\}$/);
        }
        steadyShell(shell.material);
        expect(shell.material.vertexShader).toContain("projectionMatrix * modelViewMatrix * vec4(position, 1.0)");
    });

    it("puts the renderer's latitude and longitude where the rig has them once turned", () => {
        // The renderer's own mapping from latitude and longitude to a direction.
        const renderer = (lat: number, lon: number) => {
            const phi = ((90 - lat) * Math.PI) / 180;
            const theta = ((lon + 180) * Math.PI) / 180;
            return new THREE.Vector3(-(Math.sin(phi) * Math.cos(theta)), Math.cos(phi), Math.sin(phi) * Math.sin(theta));
        };
        const turn = new THREE.Matrix4().makeRotationY(MESH_TURN);
        for (const [lat, lon] of [
            [0, 0],
            [0, 90],
            [35, -120],
            [-60, 45],
            [10, 180],
        ]) {
            const turned = renderer(lat, lon).applyMatrix4(turn).toArray();
            siteDirection({ lat, lon }).forEach((v, axis) => expect(turned[axis]).toBeCloseTo(v, 9));
        }
    });
});

describe("reading a planet in", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("asks only for the files it uses, and says nothing of others a region's folder holds", async () => {
        const folder = "bar://pack/planets/ball/";
        // A region's folder as a pack made for an earlier client has it: the patch, and beside it files that the
        // client no longer reads.
        const served: Record<string, unknown> = {
            [`${folder}planet.json`]: { regions: ["patch"] },
            [`${folder}regions/patch/region.json`]: { centre: { latDeg: 10, lonDeg: 20 }, projection: { type: "stereographic", planeHalfExtent: 0.3 } },
            [`${folder}regions/patch/normal.png`]: "a picture",
            [`${folder}regions/patch/dust.json`]: { file: "dust.png" },
            [`${folder}regions/patch/dust.png`]: "a picture",
        };
        const asked: string[] = [];
        vi.stubGlobal(
            "fetch",
            vi.fn(async (url: string) => {
                asked.push(url);
                const body = served[url];
                return { ok: url in served, status: url in served ? 200 : 404, json: async () => body, blob: async () => new Blob([String(body)]) };
            })
        );
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const decoder: PlanetDecoder = { decode: async () => ({ width: 8, height: 4, strips: [], heights: null }), dispose: () => undefined };

        const { maps } = await loadPlanet("bar://pack/planets/", "ball", 64, 1, decoder);

        expect(maps.regions?.map((region) => region.name)).toEqual(["patch"]);
        expect(asked.sort()).toEqual([`${folder}planet.json`, `${folder}regions/patch/normal.png`, `${folder}regions/patch/region.json`]);
        expect(warn).not.toHaveBeenCalled();
        disposeMaps(maps);
    });
});

describe("the stage's per-frame choices", () => {
    const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

    it("stands the sun at a set height over a place, on its western side, wherever the place is", () => {
        for (const site of [
            { lat: 0, lon: 0 },
            { lat: 40, lon: 100 },
            { lat: -70, lon: 250 },
            { lat: 90, lon: 0 },
        ]) {
            const frame = siteFrame(site, 0.7);
            const towards = placeSun(frame);
            expect(Math.hypot(...towards)).toBeCloseTo(1, 9);
            expect(dot(frame.z, towards)).toBeCloseTo(Math.sin((SUN_HEIGHT * Math.PI) / 180), 9);
            expect(dot(frame.x, towards)).toBeLessThan(0);
        }
    });

    it("swings the sun from one place's to another's without changing its length", () => {
        const [from, to] = [placeSun(siteFrame({ lat: 0, lon: 0 })), placeSun(siteFrame({ lat: 30, lon: 170 }))];
        expect(swingSun(from, to, 0)).toEqual(from.map((v) => expect.closeTo(v, 9)));
        expect(swingSun(from, to, 1)).toEqual(to.map((v) => expect.closeTo(v, 9)));
        const half = swingSun(from, to, 0.5);
        expect(Math.hypot(...half)).toBeCloseTo(1, 9);
        expect(dot(half, from)).toBeCloseTo(dot(half, to), 9);
    });

    it("wants the planet the camera is at and the one it flies towards", () => {
        const bodies = [
            { id: "here", at: [0, 0, 0] as Vec3 },
            { id: "there", at: [30000, 0, 0] as Vec3 },
            { id: "aside", at: [0, 0, 30000] as Vec3 },
        ];
        const still = { heading: [0, 0, 1] as Vec3, speed: 0 };
        expect(wantedPlanets({ pos: [3, 0, 0], ...still }, bodies)).toEqual(["here"]);
        expect(wantedPlanets({ pos: [5, 0, 0], heading: [1, 0, 0], speed: 2000 }, bodies)).toEqual(["here", "there"]);
        expect(wantedPlanets({ pos: [15000, 20, 0], heading: [1, 0, 0], speed: 40000 }, bodies)).toEqual(["there"]);
        expect(wantedPlanets({ pos: [15000, 0, 0], ...still }, bodies)).toEqual([]);
    });
});

describe("the far views' cloud drift", () => {
    const speed = 0.0005;
    const pace = speed * 60 * CLOUD_DRIFT;

    it("keeps a layer that goes round at the extra pace until the lead is full, then at its own", () => {
        let lead = 0;
        let last = cloudTurn(0, speed, false, 1, lead);
        const steps: number[] = [];
        for (let t = 1; t <= 3600; t++) {
            lead = cloudLead(lead, 1, speed, 1);
            const now = cloudTurn(t, speed, false, 1, lead);
            steps.push(now - last);
            last = now;
        }
        expect(steps[0]).toBeCloseTo(2 * pace, 12);
        expect(lead).toBeCloseTo(CLOUD_LEAD, 12);
        // Never stopped or going back once the lead is full.
        expect(steps.at(-1)).toBeCloseTo(pace, 12);
        expect(Math.min(...steps)).toBeGreaterThan(pace * 0.99);
    });

    it("lets the lead go as the eye comes in", () => {
        expect(cloudLead(CLOUD_LEAD, 0, speed, 0.5)).toBeCloseTo(CLOUD_LEAD / 2, 12);
        expect(cloudLead(CLOUD_LEAD, 0, speed, 0)).toBe(0);
    });
});
