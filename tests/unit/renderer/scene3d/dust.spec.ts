// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// What can be checked of a region's dust without a GPU: that its shader lines go in after the region patch's own,
// that nothing in it is noise or quick, that a dust map is only used on the patch it was made for, and that a
// surface it does not recognise is left alone. Whether it compiles and looks right can only be seen on screen.

import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { DUST, DUST_LIMITS, dustFlow, dustFor, dustLook, dustMatches, dustProgramKey, patchDust } from "@renderer/scene3d/stage/planet/dust";
import { CLOUD_DRIFT, patchSurface } from "@renderer/scene3d/stage/planet/planet";
import { patchRegion, regionAxes } from "@renderer/scene3d/stage/planet/region";
import { DEFAULT_CONFIG, createShaders } from "@renderer/scene3d/stage/planet/vendor/config.js";
import type { DustMap } from "@renderer/scene3d/stage/planet/dust";
import type { RegionPatch } from "@renderer/scene3d/stage/planet/region";

const half = new THREE.Vector2(0.5266, 0.2633);
const patch: RegionPatch = { name: "test", texture: new THREE.Texture(), colour: null, ...regionAxes(45.9375, 33.75), half, feather: new THREE.Vector2(0.08, 0.16), greenNorth: true };
const dust = (): DustMap => ({ texture: new THREE.Texture(), colour: new THREE.Color(0.2, 0.1, 0.05), look: dustLook(null) });

function surface(withRegion = true) {
    const config = { ...DEFAULT_CONFIG };
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    patchSurface(shader, config, createShaders(config), { clouds: null, displacement: null }, { shadows: true }, { sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) }, 1);
    if (withRegion) patchRegion(shader, patch);
    return shader;
}

describe("region dust", () => {
    it("goes into the surface's shader after the region patch's own lines", () => {
        const shader = surface();
        const vertex = shader.vertexShader;
        expect(patchDust(shader, patch, dust())).toBe(true);
        const fragment = shader.fragmentShader;
        // Nothing of it is in the vertex shader.
        expect(shader.vertexShader).toBe(vertex);

        // The haze is read where the patch has placed the pixel, and laid into the ground's colour before that
        // colour is used: so before the planet's cloud shadows and fog, which then fall on it too.
        const read = fragment.indexOf("vec4 dustHere = texture2D(uDustMap, regionUv);");
        const laid = fragment.indexOf("sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, uDustColour, dustVeil);");
        const used = fragment.indexOf("diffuseColor *= sampledDiffuseColor;");
        expect(read).toBeGreaterThan(fragment.indexOf("vec2 regionUv"));
        expect(laid).toBeGreaterThan(read);
        expect(laid).toBeLessThan(used);
        expect(fragment.indexOf("uCloudOffset", used)).toBeGreaterThan(used);
        // It shows only as far as the patch does: nothing at its border or when it has faded with distance.
        expect(fragment).toContain("(1.0 - exp(-dustDepth)) * regionWeight;");

        // Lit as a smooth layer: after the patch has put its own normal in, and before anything is lit.
        const smooth = fragment.indexOf("normal = normalize(mix(normal, normalize(vNormal) * faceDirection, dustVeil * uDustLook.w));");
        expect(smooth).toBeGreaterThan(fragment.indexOf("normal = normalize(mix(normal, regionNormal, regionWeight));"));
        expect(smooth).toBeLessThan(fragment.indexOf("#include <clearcoat_normal_fragment_begin>"));
        // Matt, after the patch's land and water have had their say, and before the lighting uses it.
        const matt = fragment.indexOf("roughnessFactor = mix(roughnessFactor, 1.0, dustVeil);");
        expect(matt).toBeGreaterThan(fragment.indexOf("roughnessFactor = max(roughnessFactor, uRegionMatt"));
        expect(matt).toBeLessThan(fragment.indexOf("#include <lights_physical_fragment>"));

        // Each line once, and each uniform declared once.
        for (const line of ["vec4 dustHere", "float dustVeil =", "uniform sampler2D uDustMap;", "uniform vec3 uDustFlow;"]) expect(fragment.split(line).length).toBe(2);
        expect(shader.uniforms.uDustLook.value).toEqual(new THREE.Vector4(DUST.amount, DUST.streaks, DUST.horizon, DUST.soften));
    });

    it("also goes in after a patch that has water", () => {
        const shader = surface(false);
        patchRegion(shader, { ...patch, water: true });
        expect(patchDust(shader, patch, dust())).toBe(true);
        const fragment = shader.fragmentShader;
        // Water is smoothed first; dust over it is then matt.
        expect(fragment.indexOf("roughnessFactor = mix(roughnessFactor, 1.0, dustVeil);")).toBeGreaterThan(fragment.indexOf("roughnessFactor = mix(roughnessFactor, mix(uRegionWaterRough"));
    });

    it("is shaped by its map and not by noise", () => {
        const before = surface();
        const shader = surface();
        patchDust(shader, patch, dust());
        // No noise is called that the surface did not already call.
        expect(shader.fragmentShader.split("snoise(").length).toBe(before.fragmentShader.split("snoise(").length);
        // The one thing the clock touches is how far along the wind the streaks are read.
        const fragment = shader.fragmentShader;
        const added = fragment.slice(fragment.indexOf("vec4 dustHere"), fragment.indexOf("diffuseColor *= sampledDiffuseColor;"));
        expect(added.split("time").length).toBe(2);
        expect(added).toContain("float dustTurn = fract(time * uDustFlow.z);");
        // Where the haze lies is read in place: it does not slide.
        expect(added).toContain("dustHere.r");
        expect(added).not.toMatch(/texture2D\(uDustMap, regionUv - [^)]*\)[^;]*\.r\b/);
    });

    it("moves as weather does: slower than the clouds, and a streak slides for minutes", () => {
        // The home planet's clouds, in degrees of arc a second (its CloudsSpeed is 0.0003 a frame at 60 frames a second).
        const clouds = (0.0003 * 60 * CLOUD_DRIFT * 180) / Math.PI;
        expect(DUST.drift).toBeLessThanOrEqual(clouds * 0.55);
        expect(DUST_LIMITS.drift).toBeLessThan(clouds);
        // A streak is begun again no more often than every couple of minutes, after sliding hundreds of kilometres.
        expect(DUST.reach / DUST.drift).toBeGreaterThanOrEqual(120);
        expect(DUST.reach).toBeGreaterThanOrEqual(DUST_LIMITS.reach);

        // On a patch twice as wide as deep, the same slide is half as much of the picture's width as of its height.
        const flow = dustFlow(half, dustLook(null));
        expect(flow.y / flow.x).toBeCloseTo(half.x / half.y, 9);
        // Five degrees on a patch 59 degrees wide.
        expect(flow.x).toBeCloseTo(5 / 59, 2);
        expect(1 / flow.z).toBeCloseTo(DUST.reach / DUST.drift, 6);
    });

    it("keeps a dust.json's own look within what stays weather", () => {
        expect(dustLook(undefined)).toEqual(DUST);
        expect(dustLook({ amount: 0.4 }).amount).toBe(0.4);
        const wild = dustLook({ drift: 5, reach: 0.1, amount: 99, streaks: -3, horizon: Number.NaN });
        expect(wild.drift).toBe(DUST_LIMITS.drift);
        expect(wild.reach / wild.drift).toBeGreaterThanOrEqual(DUST_LIMITS.turnSeconds - 1e-9);
        expect(wild.amount).toBeLessThanOrEqual(4);
        expect(wild.streaks).toBe(0);
        expect(wild.horizon).toBe(DUST.horizon);
        // Still: no drift is allowed, and then nothing is begun again.
        const still = dustLook({ drift: 0 });
        expect(still.drift).toBe(0);
        expect(dustFlow(half, still).z).toBe(0);
    });

    it("is only used on the patch it was made for", () => {
        const madeFor = { centre: { latDeg: 45.9375, lonDeg: 33.75 }, planeHalfExtents: [half.x, half.y] };
        expect(dustMatches(patch, madeFor)).toBe(true);
        expect(dustMatches(patch, { ...madeFor, centre: { latDeg: 42, lonDeg: 35 } })).toBe(false);
        expect(dustMatches(patch, { ...madeFor, planeHalfExtents: [half.y, half.y] })).toBe(false);
        expect(dustMatches(patch, { centre: madeFor.centre })).toBe(false);
        expect(dustMatches(patch, undefined)).toBe(false);

        // A dust.json may hold maps for several patches; the one for the patch now there is taken.
        const square = { file: "square.png", madeFor: { centre: madeFor.centre, planeHalfExtents: [half.y, half.y] } };
        const wide = { file: "wide.png", madeFor };
        expect(dustFor(patch, { maps: [square, wide] })?.file).toBe("wide.png");
        expect(dustFor({ ...patch, half: new THREE.Vector2(half.y, half.y) }, { maps: [square, wide] })?.file).toBe("square.png");
        expect(dustFor(patch, { maps: [square] })).toBeNull();
        expect(dustFor(patch, wide)?.file).toBe("wide.png");
        expect(dustFor(patch, null)).toBeNull();
    });

    it("leaves a surface it does not recognise alone, with a warning", () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        try {
            // No region patch in the shader: there is no place on a patch to read the map at.
            const bare = surface(false);
            const fragment = bare.fragmentShader;
            expect(patchDust(bare, patch, dust())).toBe(false);
            expect(bare.fragmentShader).toBe(fragment);
            expect(bare.uniforms.uDustMap).toBeUndefined();
            // A line it is put beside has gone.
            const changed = surface();
            changed.fragmentShader = changed.fragmentShader.replace("#include <metalnessmap_fragment>", "");
            const was = changed.fragmentShader;
            expect(patchDust(changed, patch, dust())).toBe(false);
            expect(changed.fragmentShader).toBe(was);
            expect(warn).toHaveBeenCalledTimes(2);
        } finally {
            warn.mockRestore();
        }
    });

    it("makes a surface with dust a different program from one without", () => {
        expect(dustProgramKey(null)).toBe("");
        expect(dustProgramKey(dust())).not.toBe("");
    });
});
