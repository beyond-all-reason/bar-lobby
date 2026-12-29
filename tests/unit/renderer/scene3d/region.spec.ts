// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// What can be checked of a region patch without a GPU: that its axes line up with the rig's and the planet mesh's,
// that places land on it where the patch's maker put them, and that its shader rewrite takes on top of the surface's.
// Whether it compiles and looks right can only be seen on screen.

import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { siteDirection, siteFrame } from "@renderer/scene3d/rig";
import { CLOUD_RELIEF_CALMED, CLOUD_RELIEF_FROM, CLOUD_WRAP, shadeClouds, softenCloudLight } from "@renderer/scene3d/stage/planet/cloudLight";
import { CLOUD_DETAIL, CLOUD_LAYER_TOP, cloudDepthAt, patchCloudDetail, patchCloudShadow, setCloudHeight } from "@renderer/scene3d/stage/planet/cloudDetail";
import { MESH_TURN, patchClouds, patchSurface } from "@renderer/scene3d/stage/planet/planet";
import {
    LAND,
    NOT_REGION_MESH,
    WATER,
    meshDirection,
    patchRegion,
    regionAxes,
    regionFade,
    regionGeometry,
    regionGeometryFromHeights,
    regionGroundTop,
    regionMeshTop,
    regionPoint,
    regionProgramKey,
    shoreLevels,
} from "@renderer/scene3d/stage/planet/region";
import { DEFAULT_CONFIG, createShaders } from "@renderer/scene3d/stage/planet/vendor/config.js";
import type { RegionGrid, RegionMeshFile, RegionMeshHeights, RegionPatch } from "@renderer/scene3d/stage/planet/region";

/** A direction in the mesh's own axes, turned as the mesh is turned, is the rig's direction for the same place. */
const turned = (v: THREE.Vector3) => v.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), MESH_TURN);

describe("region patch", () => {
    it("names places as the rig does once the mesh is turned", () => {
        for (const [lat, lon] of [
            [0, 0],
            [67, 0],
            [-30, 120],
            [12, -75],
        ]) {
            const rig = siteDirection({ lat, lon });
            const mesh = turned(meshDirection(lat, lon));
            expect(mesh.x).toBeCloseTo(rig[0], 9);
            expect(mesh.y).toBeCloseTo(rig[1], 9);
            expect(mesh.z).toBeCloseTo(rig[2], 9);
        }
    });

    it("has east and north where the rig's site frame has them", () => {
        const axes = regionAxes(40, 25);
        const frame = siteFrame({ lat: 40, lon: 25 });
        const east = turned(axes.east);
        const north = turned(axes.north);
        expect([east.x, east.y, east.z].map((n) => +n.toFixed(9))).toEqual(frame.x.map((n) => +n.toFixed(9)));
        expect([north.x, north.y, north.z].map((n) => +n.toFixed(9))).toEqual(frame.y.map((n) => +n.toFixed(9)));
        expect(axes.centre.dot(axes.east)).toBeCloseTo(0, 9);
        expect(axes.centre.dot(axes.north)).toBeCloseTo(0, 9);
        expect(axes.east.dot(axes.north)).toBeCloseTo(0, 9);
    });

    it("puts places on the patch where its maker does", () => {
        // A 30 degree patch: its edges are 15 degrees of arc from the centre along the two axes through it.
        const extent = 2 * Math.tan((30 * Math.PI) / 180 / 4);
        const half = { x: extent, y: extent };
        const axes = regionAxes(20, 50);
        const centre = regionPoint(axes, half, meshDirection(20, 50));
        expect(centre.x).toBeCloseTo(0, 9);
        expect(centre.y).toBeCloseTo(0, 9);
        expect(centre.inside).toBe(true);
        const northEdge = regionPoint(axes, half, meshDirection(35, 50));
        expect(northEdge.x).toBeCloseTo(0, 9);
        expect(northEdge.y).toBeCloseTo(1, 9);
        const south = regionPoint(axes, half, meshDirection(12.5, 50));
        expect(south.y).toBeLessThan(0);
        expect(south.inside).toBe(true);
        // East of the centre is to the right.
        expect(regionPoint(axes, half, meshDirection(20, 55)).x).toBeGreaterThan(0);
        expect(regionPoint(axes, half, meshDirection(20, 80)).inside).toBe(false);
        // The far side of the planet is never on the patch, whatever the projection makes of it.
        expect(regionPoint(axes, half, meshDirection(-20, 230)).inside).toBe(false);

        // A patch twice as wide as deep, as the tool makes them for the landing view: 60 degrees across. A place
        // 14 degrees north of the centre is off it; the same place is on a square patch of that width.
        const wideHalf = { x: 2 * Math.tan((60 * Math.PI) / 180 / 4), y: Math.tan((60 * Math.PI) / 180 / 4) };
        const eastEdge = regionPoint(axes, wideHalf, meshDirection(20, 50 + 28));
        expect(eastEdge.inside).toBe(true);
        expect(eastEdge.x).toBeGreaterThan(0.85);
        expect(regionPoint(axes, wideHalf, meshDirection(34, 50)).y).toBeGreaterThan(0.9);
        expect(regionPoint(axes, wideHalf, meshDirection(37, 50)).inside).toBe(false);
        expect(regionPoint(axes, { x: wideHalf.x, y: wideHalf.x }, meshDirection(37, 50)).inside).toBe(true);
    });

    it("shows fully from the close shots and not at all from the far ones", () => {
        expect(regionFade(1.31)).toBe(1);
        expect(regionFade(2.6)).toBeGreaterThan(0);
        expect(regionFade(2.6)).toBeLessThan(1);
        expect(regionFade(4.5)).toBe(0);
    });

    it("rewrites the surface's shader after the surface's own rewrites", () => {
        const config = { ...DEFAULT_CONFIG };
        const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
        patchSurface(shader, config, createShaders(config), { clouds: null, displacement: null }, { shadows: true }, { sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) }, 1);
        const region: RegionPatch = {
            name: "test",
            texture: new THREE.Texture(),
            colour: null,
            ...regionAxes(67, 0),
            half: new THREE.Vector2(0.28, 0.28),
            feather: new THREE.Vector2(0.16, 0.16),
            greenNorth: false,
        };
        const { fade } = patchRegion(shader, region, 0.5);
        // Without a colour map of its own the patch leaves the planet's colour alone.
        expect(shader.fragmentShader).not.toContain("texture2D(uRegionColour");
        expect(fade.value).toBe(1);
        expect(shader.uniforms.uRegionFade).toBe(fade);
        // Green pointing south is turned round here rather than in the texture.
        expect(shader.uniforms.uRegionScale.value).toEqual(new THREE.Vector2(0.5, -0.5));
        // Where a pixel is on the patch is worked out across and down separately, so a patch need not be square.
        expect(shader.fragmentShader).toContain("uniform vec2 uRegionHalf;");
        expect(shader.fragmentShader).toContain("uniform vec4 uRegionSides;");
        // Without a neighbour, all four sides are its outer border and fade over the feather.
        expect(shader.uniforms.uRegionSides.value).toEqual(new THREE.Vector4(0.16, 0.16, 0.16, 0.16));
        expect(shader.uniforms.uRegionShared.value).toEqual(new THREE.Vector4(0, 0, 0, 0));
        expect(shader.uniforms.uRegionHalf.value).toBe(region.half);
        expect(shader.vertexShader).toContain("vRegionDirection = position;");
        // The patch's normal replaces the planet's after the planet's normal map and before the lighting.
        const fragment = shader.fragmentShader;
        const sampled = fragment.indexOf("texture2D(uRegionNormal");
        expect(sampled).toBeGreaterThan(fragment.indexOf("mapN.xy *= normalScale;"));
        expect(sampled).toBeLessThan(fragment.indexOf("#include <lights_fragment_begin>"));
        // Where the patch is on screen is worked out before the normal needs it.
        expect(fragment.indexOf("float regionWeight")).toBeGreaterThan(0);
        expect(fragment.indexOf("float regionWeight")).toBeLessThan(sampled);
        // Declared once each.
        expect(fragment.split("uniform mat3 normalMatrix;").length).toBe(2);
        expect(fragment.split("varying vec3 vRegionDirection;").length).toBe(2);
        // Without a mesh of its own, nothing of the ball is left out and no geometry needs a height.
        expect(shader.vertexShader).not.toContain("regionHeight");
        expect(fragment).not.toContain("discard;\n" + "sampledDiffuseColor");
        expect(fragment).not.toContain("uRegionMeshShown");
    });

    /** A mesh file as a patch carries it: two triangles on four corners round (lat 0, lon 0). */
    function meshFile(): { buffer: ArrayBuffer; file: RegionMeshFile } {
        const corners = [meshDirection(1, -1), meshDirection(1, 1), meshDirection(-1, -1), meshDirection(-1, 1)];
        const vertices = corners.length;
        const buffer = new ArrayBuffer(vertices * 32 + 6 * 4);
        new Float32Array(buffer, 0, vertices * 3).set(corners.flatMap((c) => [c.x, c.y, c.z]));
        new Float32Array(buffer, vertices * 12, vertices * 2).set([0.497, 0.506, 0.503, 0.506, 0.497, 0.494, 0.503, 0.494]);
        new Float32Array(buffer, vertices * 20, vertices).set([0.1, 0.2, 0.3, 0.7]);
        new Float32Array(buffer, vertices * 24, vertices * 2).set([0, 0, 0.05, 0.5, 0.2, 1, 0.6, 1]);
        new Uint32Array(buffer, vertices * 32, 6).set([0, 2, 1, 1, 2, 3]);
        return {
            buffer,
            file: {
                file: "mesh.bin",
                vertices,
                indices: 6,
                position: { byteOffset: 0 },
                uv: { byteOffset: vertices * 12 },
                height: { byteOffset: vertices * 20 },
                rise: { byteOffset: vertices * 24 },
                index: { byteOffset: vertices * 32 },
                heightScale: 3,
            },
        };
    }

    it("takes a region's mesh as the tool baked it", () => {
        const { buffer, file } = meshFile();
        const geometry = regionGeometry(buffer, file);
        expect(geometry).not.toBeNull();
        if (!geometry) return;
        const position = geometry.getAttribute("position");
        const normal = geometry.getAttribute("normal");
        // The file is used as it arrives, with nothing copied: every array is a view of its bytes, and a vertex's
        // direction serves as both its position and its normal.
        expect(normal).toBe(position);
        for (const name of ["position", "uv", "regionHeight", "regionRise"]) expect((geometry.getAttribute(name).array as Float32Array).buffer).toBe(buffer);
        expect((geometry.getIndex()?.array as Uint32Array).buffer).toBe(buffer);
        // Unit directions, with the height beside each for the shader to place and raise it by.
        for (let i = 0; i < 4; i++) expect(new THREE.Vector3().fromBufferAttribute(position, i).length()).toBeCloseTo(1, 5);
        expect(geometry.getAttribute("regionHeight").getX(3)).toBeCloseTo(0.7, 6);
        // And what it gains for each extra "times as tall", with its share of that for the normals.
        const rise = geometry.getAttribute("regionRise");
        expect([rise.getX(1), rise.getY(1), rise.getX(3), rise.getY(3)].map((value) => Math.round(value * 100) / 100)).toEqual([0.05, 0.5, 0.6, 1]);
        expect(geometry.getAttribute("uv").getX(1)).toBeCloseTo(0.503, 6);
        expect(Array.from(geometry.getIndex()?.array ?? [])).toEqual([0, 2, 1, 1, 2, 3]);
        // Its triangles face out of the planet, as the ball's do.
        const [a, b, c] = [0, 2, 1].map((i) => new THREE.Vector3().fromBufferAttribute(position, i));
        expect(b.clone().sub(a).cross(c.clone().sub(a)).dot(a)).toBeGreaterThan(0);
        // Every height on the ball itself must say "not the region's mesh".
        expect(NOT_REGION_MESH).toBeLessThan(-0.5);
        // How high its ground can stand is found as it is taken: its highest vertex, and the most any gains.
        const top = regionMeshTop(geometry)!;
        expect(top.height).toBeCloseTo(0.7, 6);
        expect(top.rise).toBeCloseTo(0.6, 6);
    });

    it("says how high a mesh's ground stands at any height scale, and never less than is drawn", () => {
        const { buffer, file } = meshFile();
        const geometry = regionGeometry(buffer, file)!;
        const top = regionMeshTop(geometry)!;
        const height = geometry.getAttribute("regionHeight");
        const rise = geometry.getAttribute("regionRise");
        for (const scale of [0, 0.5, 1, 1.5, 3, 8]) {
            // The shader's own sum for each vertex.
            const drawn = Math.max(...[0, 1, 2, 3].map((v) => height.getX(v) + (scale - 1) * rise.getX(v)));
            expect(regionGroundTop(top, scale)).toBeGreaterThanOrEqual(drawn - 1e-6);
        }
        // Exact where the highest vertex is also the one that gains most, as here.
        expect(regionGroundTop(top, 1)).toBeCloseTo(0.7, 6);
        expect(regionGroundTop(top, 3)).toBeCloseTo(0.7 + 2 * 0.6, 6);
        // Made less tall, the ground at the border keeps its height: the top does not come down.
        expect(regionGroundTop(top, 0.25)).toBeCloseTo(0.7, 6);
        expect(regionMeshTop(null)).toBeNull();
        expect(regionMeshTop(new THREE.BufferGeometry())).toBeNull();
    });

    it("refuses a mesh file that is not what its description says", () => {
        const { buffer, file } = meshFile();
        expect(regionGeometry(buffer.slice(0, buffer.byteLength - 4), file)).toBeNull();
        expect(regionGeometry(buffer, { ...file, indices: 5 })).toBeNull();
        expect(regionGeometry(buffer, { ...file, uv: { byteOffset: 50 } })).toBeNull();
        expect(regionGeometry(buffer, { ...file, vertices: 4.5 })).toBeNull();
        // One from before the rise was added has nowhere for it.
        expect(regionGeometry(buffer, { ...file, rise: undefined } as unknown as RegionMeshFile)).toBeNull();
    });

    /**
     * A mesh sent as heights alone: a grid 4 squares across and 2 down over a patch at (lat 20, lon 170), wide
     * enough to cross the edge of the planet's maps. Heights climb to the east.
     */
    function heightsFile(): { buffer: ArrayBuffer; file: RegionMeshHeights; grid: RegionGrid } {
        const quadsAcross = 4;
        const quadsDown = 2;
        const heights: number[] = [];
        for (let j = 0; j <= quadsDown; j++) for (let i = 0; i <= quadsAcross; i++) heights.push(0.2 + 0.1 * i);
        const buffer = new ArrayBuffer(heights.length * 4);
        new Float32Array(buffer).set(heights);
        return {
            buffer,
            file: { file: "mesh.bin", form: "heights", quadsAcross, quadsDown, height: { byteOffset: 0 }, featherPixels: 10, tallerAbove: 0.3, heightScale: 2 },
            grid: { centre: { latDeg: 20, lonDeg: 170 }, half: { x: 0.4, y: 0.2 }, pixelsWide: 80, pixelsHigh: 40, featherPixels: 3 },
        };
    }
    const noPause = () => Promise.resolve();

    it("works a region's mesh out from its heights alone: a grid over the patch", async () => {
        const { buffer, file, grid } = heightsFile();
        const geometry = await regionGeometryFromHeights(buffer, file, grid, noPause);
        expect(geometry).not.toBeNull();
        if (!geometry) return;
        const position = geometry.getAttribute("position");
        expect(position.count).toBe(15);
        expect(geometry.getAttribute("normal")).toBe(position);
        // The heights are the file's own bytes; everything else is worked out.
        expect((geometry.getAttribute("regionHeight").array as Float32Array).buffer).toBe(buffer);
        expect(geometry.getAttribute("regionHeight").getX(4)).toBeCloseTo(0.6, 6);

        // Every vertex is a unit direction standing where the patch's own projection puts its place on the grid:
        // the corners at the patch's corners, the middle at its centre.
        const axes = regionAxes(grid.centre.latDeg, grid.centre.lonDeg);
        const at = (i: number, j: number) => new THREE.Vector3().fromBufferAttribute(position, j * 5 + i);
        for (let v = 0; v < 15; v++) expect(new THREE.Vector3().fromBufferAttribute(position, v).length()).toBeCloseTo(1, 6);
        for (const [i, j, x, y] of [
            [0, 0, -1, 1],
            [4, 0, 1, 1],
            [0, 2, -1, -1],
            [4, 2, 1, -1],
            [2, 1, 0, 0],
            [3, 0, 0.5, 1],
        ]) {
            const point = regionPoint(axes, grid.half, at(i, j));
            expect([point.x, point.y].map((value) => Math.round(value * 1e5) / 1e5)).toEqual([x, y]);
        }
        expect(at(2, 1).distanceTo(axes.centre)).toBeLessThan(1e-6);

        // Its place on the planet's maps is its own latitude and longitude, and across the maps' edge u runs on past
        // 1 instead of jumping back.
        const uv = geometry.getAttribute("uv");
        for (let v = 0; v < 15; v++) {
            const d = new THREE.Vector3().fromBufferAttribute(position, v);
            expect(uv.getY(v)).toBeCloseTo(Math.asin(d.y) / Math.PI + 0.5, 6);
            if (v % 5 > 0) expect(uv.getX(v)).toBeGreaterThan(uv.getX(v - 1));
        }
        expect(uv.getX(2)).toBeCloseTo((170 + 180) / 360, 6);
        expect(uv.getX(4)).toBeGreaterThan(1);

        // Two triangles a square, counter-clockwise seen from outside the planet.
        const index = geometry.getIndex();
        expect(index?.count).toBe(4 * 2 * 6);
        expect(Array.from((index?.array as Uint32Array).slice(0, 6))).toEqual([0, 5, 1, 1, 5, 6]);
        const [a, b, c] = [0, 5, 1].map((v) => new THREE.Vector3().fromBufferAttribute(position, v));
        expect(b.clone().sub(a).cross(c.clone().sub(a)).dot(a)).toBeGreaterThan(0);
    });

    it("gives a mesh of heights the rise the tool would have written: height above the datum, faded out at the border", async () => {
        const { buffer, file, grid } = heightsFile();
        const geometry = await regionGeometryFromHeights(buffer, file, grid, noPause);
        const rise = geometry!.getAttribute("regionRise");
        const pair = (v: number) => [rise.getX(v), rise.getY(v)].map((value) => Math.round(value * 1e4) / 1e4);
        // The middle of the patch is well inside the fade (the file's 10 pixels, not the patch's 3), and 0.1 above
        // the datum: it gains that for each extra "times as tall" and takes the whole of the exaggeration.
        expect(pair(1 * 5 + 2)).toEqual([0.1, 1]);
        // At and below the datum nothing rises, however far inside.
        expect(pair(1 * 5 + 1)).toEqual([0, 0]);
        expect(pair(1 * 5 + 0)).toEqual([0, 0]);
        // On the border nothing rises either: the patch must still meet the planet there.
        for (const v of [3, 4, 9, 13, 14]) expect(pair(v)).toEqual([0, 0]);
        // The top of a mesh worked out here is found on the way: the heights climb to 0.6 at the east border, where
        // nothing rises, and the most any vertex gains is that of the one next in from it, 0.2 above the datum.
        const top = regionMeshTop(geometry)!;
        expect(top.height).toBeCloseTo(0.6, 6);
        expect(top.rise).toBeCloseTo(0.2, 6);
        // With no fade width of its own, the file takes the patch's.
        const withPatchFade = await regionGeometryFromHeights(buffer, { ...file, featherPixels: undefined }, { ...grid, featherPixels: 1000 }, noPause);
        expect(withPatchFade!.getAttribute("regionRise").getY(1 * 5 + 2)).toBeLessThan(0.01);
    });

    it("gives the page a turn while it works a large grid out, and comes to the same mesh", async () => {
        const quadsAcross = 8;
        const quadsDown = 100;
        const buffer = new ArrayBuffer((quadsAcross + 1) * (quadsDown + 1) * 4);
        const { grid } = heightsFile();
        const file: RegionMeshHeights = { form: "heights", quadsAcross, quadsDown, height: { byteOffset: 0 } };
        let turns = 0;
        const counted = await regionGeometryFromHeights(buffer, file, grid, () => {
            turns++;
            return Promise.resolve();
        });
        expect(turns).toBeGreaterThan(2);
        const straight = await regionGeometryFromHeights(buffer, file, grid, noPause);
        expect(Array.from(counted!.getAttribute("position").array as Float32Array)).toEqual(Array.from(straight!.getAttribute("position").array as Float32Array));
        expect(counted!.getIndex()?.count).toBe(quadsAcross * quadsDown * 6);
    });

    it("refuses a file of heights that is not what its description says", async () => {
        const { buffer, file, grid } = heightsFile();
        expect(await regionGeometryFromHeights(buffer.slice(0, buffer.byteLength - 4), file, grid, noPause)).toBeNull();
        expect(await regionGeometryFromHeights(buffer, { ...file, quadsAcross: 5 }, grid, noPause)).toBeNull();
        expect(await regionGeometryFromHeights(buffer, { ...file, quadsDown: 0 }, grid, noPause)).toBeNull();
        expect(await regionGeometryFromHeights(buffer, { ...file, quadsAcross: 2.5 }, grid, noPause)).toBeNull();
        expect(await regionGeometryFromHeights(buffer, { ...file, quadsAcross: 100000 }, grid, noPause)).toBeNull();
        expect(await regionGeometryFromHeights(buffer, { ...file, height: { byteOffset: 2 } }, grid, noPause)).toBeNull();
        expect(await regionGeometryFromHeights(buffer, { ...file, height: undefined } as unknown as RegionMeshHeights, grid, noPause)).toBeNull();
        expect(await regionGeometryFromHeights(buffer, file, { ...grid, half: { x: 0, y: 0.2 } }, noPause)).toBeNull();
    });

    it("raises a region's mesh by its own heights and leaves the ball out under it", () => {
        const config = { ...DEFAULT_CONFIG };
        const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
        patchSurface(shader, config, createShaders(config), { clouds: null, displacement: null }, { shadows: true }, { sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) }, 1);
        const { buffer, file } = meshFile();
        const region: RegionPatch = {
            name: "test",
            texture: new THREE.Texture(),
            colour: null,
            ...regionAxes(0, 0),
            half: new THREE.Vector2(0.28, 0.28),
            feather: new THREE.Vector2(0.16, 0.16),
            greenNorth: true,
            mesh: regionGeometry(buffer, file),
            heightScale: 3,
            radius: 5,
        };
        const { meshShown, heightScale } = patchRegion(shader, region);
        expect(meshShown.value).toBe(1);
        expect(shader.uniforms.uRegionMeshShown).toBe(meshShown);
        // How tall the ground stands starts where the patch asks and is one number to change, with no rebake.
        expect(heightScale.value).toBe(3);
        expect(shader.uniforms.uRegionHeightScale).toBe(heightScale);
        // Raised after the ball's own raising, on the same scale and from the same level.
        const vertex = shader.vertexShader;
        const raised = vertex.indexOf("(regionHeight + (uRegionHeightScale - 1.0) * regionRise.x) * displacementScale + displacementBias");
        expect(raised).toBeGreaterThan(vertex.indexOf("#include <displacementmap_vertex>"));
        expect(raised).toBeLessThan(vertex.indexOf("#include <project_vertex>"));
        expect(vertex.split("attribute float regionHeight;").length).toBe(2);
        // Its vertices arrive as unit directions and are put at the ball's radius here, whether or not the planet
        // has a height map to raise them by.
        const placed = vertex.indexOf("transformed = position * (uRegionRadius + regionLift);");
        expect(placed).toBeGreaterThan(vertex.indexOf("#endif", raised));
        expect(shader.uniforms.uRegionRadius.value).toBe(5);
        // The ball is left out once it is known where on the patch the pixel is, and only the ball.
        const fragment = shader.fragmentShader;
        const leftOut = fragment.indexOf("vRegionMesh < 0.5");
        expect(leftOut).toBeGreaterThan(fragment.indexOf("float regionCover"));
        expect(fragment.indexOf("float regionCover")).toBeGreaterThan(0);
        expect(fragment.slice(leftOut, fragment.indexOf("\n", leftOut))).toContain("discard;");
        expect(fragment.split("varying float vRegionMesh;").length).toBe(2);
        // Taller ground is steeper: the patch's normal is steepened by the same number, where the ground is taller.
        const steepened = fragment.indexOf("regionN.xy *= 1.0 + (uRegionHeightScale - 1.0) * vRegionRise;");
        expect(steepened).toBeGreaterThan(fragment.indexOf("regionN.xy *= uRegionScale;"));
        expect(steepened).toBeLessThan(fragment.indexOf("vec3 regionSum"));
        expect(fragment.split("uniform float uRegionHeightScale;").length).toBe(2);
        expect(vertex.split("uniform float uRegionHeightScale;").length).toBe(2);
    });

    it("lays water over a patch that says where its water is, and only over that", () => {
        const config = { ...DEFAULT_CONFIG };
        const make = () => {
            const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
            patchSurface(shader, config, createShaders(config), { clouds: null, displacement: null }, { shadows: true }, { sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) }, 1);
            return shader;
        };
        const patch: RegionPatch = {
            name: "test",
            texture: new THREE.Texture(),
            colour: null,
            ...regionAxes(42, 35),
            half: new THREE.Vector2(0.28, 0.28),
            feather: new THREE.Vector2(0.16, 0.16),
            greenNorth: true,
        };

        const dry = make();
        patchRegion(dry, patch);
        expect(dry.fragmentShader).not.toContain("regionWater");
        expect(dry.uniforms.uRegionWaterRough).toBeUndefined();
        // Every patch's land is made matt where the patch shows, after the surface has read its own roughness and
        // before the lighting uses it: steep sun-facing slopes must not flash white. And so is the ball's own land
        // outside the patch, by its roughness, or a low sun behind the planet lights it as a pale sheet beside the
        // patch's matt relief; the ball's water, the smoothest of its roughness map, keeps its gloss.
        const matt = dry.fragmentShader.indexOf("roughnessFactor = max(roughnessFactor, uRegionMatt * max(regionWeight, smoothstep(uRegionBallLand.x, uRegionBallLand.y, roughnessFactor)));");
        expect(dry.uniforms.uRegionBallLand.value).toEqual(new THREE.Vector2(...LAND.ballLand));
        expect(matt).toBeGreaterThan(dry.fragmentShader.indexOf("float roughnessFactor = roughness;"));
        expect(matt).toBeLessThan(dry.fragmentShader.indexOf("#include <lights_physical_fragment>"));
        expect(dry.uniforms.uRegionMatt.value).toBe(LAND.matt);
        expect(LAND.matt).toBeGreaterThan(0.85);

        const wet = make();
        patchRegion(wet, { ...patch, water: true });
        const fragment = wet.fragmentShader;
        // Where the water is comes from the normal map's fourth channel, read where the patch is placed.
        const read = fragment.indexOf("texture2D(uRegionNormal, regionUv).a");
        expect(read).toBeGreaterThan(fragment.indexOf("float regionWeight"));
        // Smooth, before the lighting works out its shine from the roughness.
        const smooth = fragment.indexOf("roughnessFactor = mix(roughnessFactor");
        // After the land has been made matt, so water is not held to the land's roughness.
        expect(smooth).toBeGreaterThan(fragment.indexOf("roughnessFactor = max(roughnessFactor, uRegionMatt"));
        expect(smooth).toBeLessThan(fragment.indexOf("#include <lights_physical_fragment>"));
        // Flat, where the patch's normal is used.
        expect(fragment.indexOf("regionN.xy *= 1.0 - regionWaterHere;")).toBeGreaterThan(fragment.indexOf("regionN.xy *= uRegionScale;"));
        // It keeps the sun's shine that the land is denied, straight after the surface has cut it down.
        const cut = fragment.indexOf("reflectedLight.directSpecular *= shadowMask");
        const kept = fragment.indexOf("reflectedLight.directSpecular *= mix(1.0, uRegionWaterLight.x, regionWater);");
        expect(kept).toBeGreaterThan(cut);
        expect(fragment.slice(cut, kept).split(";").length).toBe(2);
        // And mirrors the sky, added to the light leaving the surface before it is written out.
        const sky = fragment.indexOf("outgoingLight += regionWater");
        expect(sky).toBeGreaterThan(fragment.indexOf("vec3 outgoingLight"));
        expect(sky).toBeLessThan(fragment.indexOf("#include <opaque_fragment>"));
        // Water is paler near its shores: how open it is comes from the same picture read much more coarsely, the
        // shallows colour goes into the surface's own colour (so the night side stays dark), only on water, and the
        // deep middle keeps a little less of the sky's sheen.
        expect(fragment).toContain("textureLod(uRegionNormal, regionUv, uRegionShore.x).a");
        expect(fragment).toContain("float regionShallow = regionWater * (1.0 - smoothstep(");
        const shallows = fragment.indexOf("diffuseColor.rgb = mix(diffuseColor.rgb, uRegionWaterShallow, regionShallow * uRegionWaterDepth.x);");
        expect(shallows).toBeGreaterThan(fragment.indexOf("diffuseColor *= sampledDiffuseColor;"));
        expect(shallows).toBeLessThan(fragment.indexOf("#include <lights_physical_fragment>"));
        expect(dry.fragmentShader).not.toContain("uRegionWaterShallow");
        expect(wet.uniforms.uRegionWaterDepth.value.x).toBe(WATER.shallowStrength);
        expect(wet.uniforms.uRegionWaterDepth.value.y).toBe(WATER.deepSheen);
        expect(WATER.deepSheen).toBeGreaterThan(0.3);
        expect(WATER.deepSheen).toBeLessThan(1);
        // Read as if 256 pixels wide and 64, whatever the picture's size: the shallows are as wide on the ground.
        expect(shoreLevels({ image: { width: 8192 } } as unknown as THREE.Texture)).toEqual([5, 7]);
        expect(shoreLevels({ image: { width: 2048 } } as unknown as THREE.Texture)).toEqual([3, 5]);
        expect(shoreLevels(new THREE.Texture())).toEqual([5, 7]);
        // Nothing is laid over the water that could read as a pattern: the sky's reflection does not move or vary
        // but with the water's own depth, and the weather's slow swells reach only the sharpness of the sun's glint.
        expect(fragment.slice(sky, fragment.indexOf("\n", sky))).not.toContain("regionRuffle");
        expect(fragment.split("regionRuffle").length).toBe(3);
        expect(fragment).toContain("time * uRegionWaterWind.y");
        // Swells a tenth of the planet across that take minutes to pass, not patches the size of a lake.
        expect(WATER.patches).toBeLessThanOrEqual(6);
        expect(WATER.travel).toBeLessThanOrEqual(0.01);
        expect(wet.uniforms.uRegionWaterRough.value).toEqual(new THREE.Vector2(WATER.calm, WATER.ruffled));
        expect(WATER.calm).toBeLessThan(WATER.ruffled);
        // Each kind of patch is a different program.
        expect(new Set([patch, { ...patch, water: true }, { ...patch, colour: new THREE.Texture() }, { ...patch, mesh: new THREE.BufferGeometry() }].map(regionProgramKey)).size).toBe(4);
    });

    it("wraps the sun's light round clouds that have a relief map", () => {
        const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
        patchClouds(shader, { sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) });
        shadeClouds(shader);
        softenCloudLight(shader);
        // The relief map's own shading is painted on the cloud straight after its colour is read, and its lumps
        // turn the surface, but both only where the cloud map says the cloud is thick: in thin cloud the relief map
        // holds hard-edged speckle, which close up showed as dark squares on every small cloud.
        const trusted = `smoothstep( ${CLOUD_RELIEF_FROM[0].toFixed(3)}, ${CLOUD_RELIEF_FROM[1].toFixed(3)}, sampledDiffuseColor.a )`;
        expect(shader.fragmentShader).toContain(
            `#include <map_fragment>\n#if defined( USE_NORMALMAP ) && defined( USE_MAP )\ndiffuseColor.rgb *= mix( 1.0, texture2D( normalMap, vNormalMapUv ).a, ${trusted} );`
        );
        expect(shader.fragmentShader).toContain(
            `#include <normal_fragment_maps>\n#if defined( USE_NORMALMAP ) && defined( USE_MAP )\nnormal = normalize( mix( nonPerturbedNormal, normal, ${trusted} ) );`
        );
        expect(THREE.ShaderChunk.normal_fragment_begin).toContain("vec3 nonPerturbedNormal = normal;");
        expect(CLOUD_RELIEF_FROM[0]).toBeGreaterThan(0.2);
        // three's lighting is written out in full with the one line changed, and no longer pulled in by name.
        expect(shader.fragmentShader).not.toContain("#include <lights_physical_pars_fragment>");
        expect(shader.fragmentShader).toContain(`+ ${CLOUD_WRAP.toFixed(3)} ) / ${(1 + CLOUD_WRAP).toFixed(3)} )`);
        expect(shader.fragmentShader).not.toContain("float dotNL = saturate( dot( geometryNormal, directLight.direction ) );");
        expect(shader.fragmentShader).toContain("vec3 irradiance = dotNL * directLight.color;");
    });

    it("breaks a cloud map up with the detail picture, taking cloud away and never adding any", () => {
        const make = () => ({ uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader });
        const detail = { image: { width: 1024 } } as unknown as THREE.Texture;
        const shader = make();
        patchClouds(shader, { sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) });
        shadeClouds(shader);
        softenCloudLight(shader);
        const handles = patchCloudDetail(shader, detail);
        const fragment = shader.fragmentShader;
        // Read where the point is on the cloud layer itself, so the detail turns with the clouds.
        expect(shader.vertexShader).toContain("vCloudDetailAt = normalize(position);");
        expect(shader.uniforms.uCloudDetail.value).toBe(detail);
        // The noise is worked out first, then the cloud map is read (pulled a little aside by the wisps), then cloud
        // is taken away: three's own map reading is written out with the one change, and not pulled in by name.
        const noise = fragment.indexOf("cloudDetailNoise = smoothstep(");
        const read = fragment.indexOf("texture2D( map, vMapUv + cloudDetailPull )");
        const kept = fragment.indexOf("diffuseColor.a = cloudDetailCover;");
        expect(noise).toBeGreaterThan(0);
        expect(read).toBeGreaterThan(noise);
        expect(kept).toBeGreaterThan(read);
        expect(fragment).not.toContain("#include <map_fragment>");
        // Only ever less cloud than the map has, or as much: what is kept is the map's thickness times a share,
        // and where the map has none there is none.
        expect(fragment).toContain("float cloudDetailLeft = clamp((cloudDetailThick - cloudDetailWear) / (1.0 - cloudDetailWear), 0.0, 1.0);");
        expect(fragment).toContain("float cloudDetailCover = min(1.0, cloudDetailLeft * cloudDetailGain);");
        // The layer has depth: each look is stepped down through it from the sheet, reading the cloud map where
        // each step is over, only for the side of the sheet that faces the eye, and only as far as the eye's
        // closeness asks. Looked straight down through, a cloud blocks what its map says.
        expect(fragment).toContain(`for (int cloudSlabI = 0; cloudSlabI < ${CLOUD_DETAIL.slab.steps}; cloudSlabI++) {`);
        expect(fragment).toContain("if (cloudSlabOn > 0.002 && cloudSlabInto < 0.0) {");
        expect(fragment).toContain("float cloudSlabBlocks = -log(1.0 - 0.97 * cloudSlabCover) / cloudSlabTop;");
        expect(fragment).toContain("cloudDetailCover = mix(cloudDetailCover, cloudSlabBlocked, cloudSlabOn);");
        // Cloud shades itself: each bit of cloud that shows looks towards the sun for cloud in the way, and is
        // darker for it, but never black.
        expect(fragment).toContain("vec3 cloudSlabSunward = cloudSlabAt + uCloudSun * (cloudSlabDeep * (cloudSlabJ == 0 ? 0.35 : 1.0));");
        expect(fragment).toContain(`* mix(${CLOUD_DETAIL.slab.dark.toFixed(3)}, 1.0, cloudSlabSunlit);`);
        expect(CLOUD_DETAIL.slab.dark).toBeGreaterThan(0.25);
        expect(handles.sun.value.length()).toBeCloseTo(1, 9);
        expect(fragment).not.toContain("UCLOUD_");
        // The layer stands up from its base, and the ball drawn is its top: in its own space the top is at 1 and
        // the base a little under.
        expect(handles.slab.value.x).toBeCloseTo(CLOUD_DETAIL.slab.deep / CLOUD_LAYER_TOP, 9);
        expect(CLOUD_LAYER_TOP).toBeGreaterThan(1);
        // Its base is kept clear of the planet's highest ground (see look.ts), so a look through it is never tested
        // against the ground, and cloud fills the layer from its base up.
        expect(fragment).not.toContain("cloudSlabGround");
        expect(shader.uniforms.uCloudGround).toBeUndefined();
        expect(fragment).toContain("smoothstep(0.0, 0.18, cloudSlabUp);");
        // The far side of the ball is not drawn as well where the layer has depth: a skimming look has been walked
        // through it already, and a second sheet at the layer's top stood over the horizon like deeper air.
        expect(fragment).toContain("} else if (cloudSlabOn > 0.002) {");
        expect(fragment).toContain("cloudDetailCover *= 1.0 - cloudSlabOn;");
        expect(CLOUD_DETAIL.slab.deep).toBeLessThanOrEqual(0.004);
        // Its height can be changed while it is on show: the layer's depth, in the layer's own units, follows.
        const taller = make();
        patchClouds(taller, { sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) });
        const tallerHandles = patchCloudDetail(taller, detail);
        setCloudHeight(tallerHandles, 0.01);
        expect(tallerHandles.slab.value.x).toBeCloseTo(0.01 / 1.01, 9);
        expect(handles.slab.value.w).toBe(0);
        expect(cloudDepthAt(1.3)).toBe(1);
        expect(cloudDepthAt(5)).toBe(0);
        // Off where it would be too small on screen to read, so a planet seen whole is its artist's own.
        expect(fragment).toContain("cloudDetailK = uCloudDetailLook.z * (1.0 - smoothstep(uCloudDetailLight.y, uCloudDetailLight.z");
        expect(CLOUD_DETAIL.fadeFrom).toBeLessThan(CLOUD_DETAIL.fadeTo);
        // The puffs' own lumps come after the relief map's have been calmed in thin cloud, where the puffs are.
        expect(fragment.indexOf("float cloudDetailTilt = length(cloudDetailSlope);")).toBeGreaterThan(fragment.indexOf(CLOUD_RELIEF_CALMED));
        // And are never steeper than a set slope: unbounded, a puff's hard edge turned the surface over.
        expect(fragment).toContain("cloudDetailSlope *= min(1.0, uCloudDetailRelief.y * cloudDetailFlat / max(cloudDetailTilt, 1e-30));");
        expect(CLOUD_DETAIL.steepest).toBeLessThanOrEqual(1.2);
        // Strength is set each frame through this.
        expect(handles.look.value.z).toBe(CLOUD_DETAIL.strength);
        handles.look.value.z = 0;
        expect((shader.uniforms.uCloudDetailLook.value as THREE.Vector4).z).toBe(0);
        // Without a relief map the lumps go straight after three's own.
        const plain = make();
        patchClouds(plain, { sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) });
        patchCloudDetail(plain, detail);
        expect(plain.fragmentShader).toContain("#include <normal_fragment_maps>\n{\n    vec3 cloudDetailX");
    });

    it("casts the shadows of the clouds as the detail draws them, away from the sun", () => {
        const config = { ...DEFAULT_CONFIG };
        const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
        patchSurface(shader, config, createShaders(config), { clouds: null, displacement: null }, { shadows: true }, { sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) }, 1);
        const before = shader.fragmentShader;
        // The renderer's own two lines, which read the cloud map straight above the ground.
        expect(before).toContain("vec4 cloudTex = texture2D(tClouds, shadowUv);");
        expect(before).toContain("float boostedCloud = min(cloudTex.r * cloudTex.a * uShadowBoost, 1.0);");
        const detail = { image: { width: 1024 } } as unknown as THREE.Texture;
        const handles = patchCloudShadow(shader, detail, 5.5);
        const fragment = shader.fragmentShader;
        expect(fragment).not.toContain("vec4 cloudTex = texture2D(tClouds, shadowUv);");
        // Read up the sun's ray, in the cloud layer's own turned space, worn by the same noise as the cloud. How far
        // up is measured from this bit of ground's own height to the middle of the layer, which stands at one
        // height over the whole planet: further above a plain than above a peak.
        expect(fragment).toContain("float cloudShadowHigh = max(uCloudShadowSun.w / max(vCloudShadowRadius, 0.0001) - 1.0, 0.0);");
        expect(fragment).toContain("vec3 cloudShadowUp = normalize(cloudShadowHere + uCloudShadowSun.xyz * (cloudShadowHigh / max(dot(cloudShadowHere, uCloudShadowSun.xyz), 0.2)));");
        expect(fragment).toContain("float cloudShadowC = cos(uCloudShadowTurn), cloudShadowS = sin(uCloudShadowTurn);");
        expect(fragment).toContain("float boostedCloud = min(cloudShadowCover * uShadowBoost, 1.0);");
        expect(fragment).not.toContain("UCLOUD_");
        // The rest of the renderer's shadow is as it was.
        expect(fragment).toContain("float shadowVal = boostedCloud * uShadowOpacity;");
        expect(shader.vertexShader).toContain("vCloudShadowAt = normalize(position);");
        expect(shader.uniforms.uCloudShadowDetail.value).toBe(detail);
        expect(handles.sun.value.w).toBe(5.5);
        expect(handles.look.value.z).toBe(CLOUD_DETAIL.strength);

        // On a planet with a region mesh, that mesh's ground is measured after its own raising too.
        const meshed = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
        patchSurface(meshed, config, createShaders(config), { clouds: null, displacement: null }, { shadows: true }, { sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) }, 1);
        patchRegion(meshed, {
            name: "test",
            texture: new THREE.Texture(),
            colour: null,
            ...regionAxes(10, 20),
            half: new THREE.Vector2(0.3, 0.3),
            feather: new THREE.Vector2(0.1, 0.1),
            greenNorth: true,
            mesh: new THREE.BufferGeometry(),
        });
        patchCloudShadow(meshed, detail, 5.5);
        expect(meshed.vertexShader.indexOf("vCloudShadowRadius = length(transformed);")).toBeGreaterThan(meshed.vertexShader.indexOf("transformed = position * (uRegionRadius + regionLift);"));
    });

    it("puts a patch's colour in place of the planet's before the cloud shadows and fog", () => {
        const config = { ...DEFAULT_CONFIG };
        const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
        patchSurface(shader, config, createShaders(config), { clouds: null, displacement: null }, { shadows: true }, { sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) }, 1);
        const colour = new THREE.Texture();
        patchRegion(shader, {
            name: "test",
            texture: new THREE.Texture(),
            colour,
            ...regionAxes(67, 0),
            half: new THREE.Vector2(0.28, 0.28),
            feather: new THREE.Vector2(0.16, 0.16),
            greenNorth: true,
        });
        expect(shader.uniforms.uRegionColour.value).toBe(colour);
        const fragment = shader.fragmentShader;
        const mixed = fragment.indexOf("texture2D(uRegionColour");
        // Where the patch is on screen is worked out once, before its first use.
        expect(fragment.split("float regionWeight").length).toBe(2);
        expect(fragment.indexOf("float regionWeight")).toBeLessThan(mixed);
        expect(mixed).toBeGreaterThan(fragment.indexOf("texture2D( map, finalUV )"));
        expect(mixed).toBeLessThan(fragment.indexOf("boostedCloud * uShadowOpacity"));
        expect(mixed).toBeLessThan(fragment.indexOf("uFogColor, fogFactor"));
    });
});
