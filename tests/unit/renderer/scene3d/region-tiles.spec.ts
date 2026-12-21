// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A planet with more than one region: tiles of one eroded run drawn side by side. What can be checked without a GPU:
// that every region listed is read, that the tiles' shares add up to one across their overlap, that only their outer
// sides fade to the planet, and that the ground under a mark is found across the join.
// Everything here is made up: a planet that does not exist, with synthetic heights and no pictures.

import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { planetTuning } from "@renderer/scene3d/planetTuning";
import { buildPlanet, disposeMaps, loadPlanet } from "@renderer/scene3d/stage/planet/planet";
import type { PlanetMaps } from "@renderer/scene3d/stage/planet/planet";
import { arrangeRegions, loadRegions, planeDirection, regionAxes, regionHead, regionWeights } from "@renderer/scene3d/stage/planet/region";
import type { RegionFile, RegionPatch } from "@renderer/scene3d/stage/planet/region";
import type { PlanetDecoder } from "@renderer/scene3d/stage/planet/decode";

const DEG = Math.PI / 180;
const folder = "bar://pack/planets/nowhere/";

/**
 * A made-up run, eroded as one: 400 pixels square over a projection centred at 20 N, 40 E, cut north to south into
 * two tiles 220 rows deep that overlap by 40 rows across the middle, as a run is cut into tiles.
 */
const RUN = { centre: { latDeg: 20, lonDeg: 40 }, half: 0.25, pixels: 400, rows: 220, overlap: 40, fade: 32, quadsAcross: 40, quadsDown: 22 };
const perPixel = (2 * RUN.half) / RUN.pixels;
const rects = {
    north: { xMin: -RUN.half, xMax: RUN.half, yMin: RUN.half - RUN.rows * perPixel, yMax: RUN.half },
    south: { xMin: -RUN.half, xMax: RUN.half, yMin: -RUN.half, yMax: -RUN.half + RUN.rows * perPixel },
};
/** The run's ground: low everywhere but for one peak in the south tile, just south of the overlap. */
const PEAK = { x: 0, y: -0.05, height: 0.7, base: 0.2, radius: 0.02 };
const groundAt = (x: number, y: number) => PEAK.base + (PEAK.height - PEAK.base) * Math.max(0, 1 - Math.hypot(x - PEAK.x, y - PEAK.y) / PEAK.radius);

function tileFile(name: "north" | "south", listOverlaps = true): RegionFile {
    const other = name === "north" ? "south" : "north";
    const shared = name === "north" ? "south" : "north";
    const fadeSides = { west: RUN.fade, east: RUN.fade, north: RUN.fade, south: RUN.fade, [shared]: 0 };
    return {
        centre: RUN.centre,
        pixelsWide: RUN.pixels,
        pixelsHigh: RUN.rows,
        projection: { type: "stereographic", planeHalfExtents: [RUN.half, RUN.half] },
        normal: { file: "normal.png", green: "north (image up)" },
        colour: { file: "colour.png" },
        water: { file: "normal.png", channel: "alpha" },
        edgeBlend: { pixels: RUN.fade, sides: fadeSides },
        mesh: { file: "mesh.bin", form: "heights", quadsAcross: RUN.quadsAcross, quadsDown: RUN.quadsDown, height: { byteOffset: 0 }, featherPixels: RUN.fade, tallerAbove: 0.06 },
        tile: {
            index: name === "north" ? 0 : 1,
            of: 2,
            name,
            planeRect: rects[name],
            overlaps: listOverlaps ? [{ side: shared, withTile: `run-${other}`, rows: RUN.overlap }] : undefined,
            fadeSides,
        },
    };
}

/** A tile's heights, sampled from the run's ground where each vertex stands: identical where the tiles overlap. */
function tileHeights(name: "north" | "south"): ArrayBuffer {
    const rect = rects[name];
    const across = RUN.quadsAcross + 1;
    const heights = new Float32Array(across * (RUN.quadsDown + 1));
    for (let j = 0; j <= RUN.quadsDown; j++)
        for (let i = 0; i < across; i++) heights[j * across + i] = groundAt(rect.xMin + (i * (rect.xMax - rect.xMin)) / RUN.quadsAcross, rect.yMax - (j * (rect.yMax - rect.yMin)) / RUN.quadsDown);
    return heights.buffer;
}

/** Serve a made-up planet's files; `listed` is planet.json's regions. */
function serve(listed: string[], files: Record<string, RegionFile> = { "run-north": tileFile("north"), "run-south": tileFile("south") }) {
    const served: Record<string, unknown> = { [`${folder}planet.json`]: { regions: listed } };
    for (const [name, file] of Object.entries(files)) {
        served[`${folder}regions/${name}/region.json`] = file;
        served[`${folder}regions/${name}/normal.png`] = "a picture";
        served[`${folder}regions/${name}/colour.png`] = "a picture";
        served[`${folder}regions/${name}/mesh.bin`] = tileHeights(name.endsWith("north") ? "north" : "south");
    }
    const asked: string[] = [];
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
            asked.push(url);
            const body = served[url];
            return { ok: url in served, status: url in served ? 200 : 404, json: async () => body, blob: async () => new Blob(["a picture"]), arrayBuffer: async () => body };
        })
    );
    return asked;
}
const decoder: PlanetDecoder = { decode: async () => ({ width: RUN.pixels, height: RUN.rows, strips: [], heights: null }), dispose: () => undefined };
const loadTiles = (names = ["run-north", "run-south"]) => loadRegions(folder, names, 1, 5, decoder);

/** The direction of a place on the run's plane. */
const axes = regionAxes(RUN.centre.latDeg, RUN.centre.lonDeg);
const onPlane = (x: number, y: number) => planeDirection(axes, x, y);
const latLon = (d: THREE.Vector3) => ({ lat: Math.asin(d.y) / DEG, lon: Math.atan2(-d.z, d.x) / DEG });

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const id of Object.keys(planetTuning.planets)) delete planetTuning.planets[id];
});

describe("regions in tiles", () => {
    it("reads every region a planet lists, and knows two tiles of one run for what they are", async () => {
        const asked = serve(["run-north", "run-south"]);
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const { maps } = await loadPlanet("bar://pack/planets/", "nowhere", 64, 1, decoder);
        expect(maps.regions?.map((region) => region.name)).toEqual(["run-north", "run-south"]);
        for (const name of ["run-north", "run-south"]) for (const file of ["region.json", "normal.png", "colour.png", "mesh.bin"]) expect(asked).toContain(`${folder}regions/${name}/${file}`);
        expect(warn).not.toHaveBeenCalled();
        const [north, south] = maps.regions!;
        // One set; each shares the side the other overlaps, and the overlap is 40 of its 220 rows deep.
        expect(north.set).toBe(south.set);
        expect(north.shared?.toArray()).toEqual([0, 0, 1, 0]);
        expect(south.shared?.toArray()).toEqual([0, 0, 0, 1]);
        expect(north.sides?.z).toBeCloseTo((2 * RUN.overlap) / RUN.rows, 9);
        // The outer sides fade over the run's own fade, a share of each half of the tile.
        expect(north.sides?.x).toBeCloseTo((2 * RUN.fade) / RUN.pixels, 9);
        expect(north.sides?.w).toBeCloseTo((2 * RUN.fade) / RUN.rows, 9);
        // Each tile is its rectangle of the run's one projection.
        expect(north.centre.distanceTo(south.centre)).toBe(0);
        expect(north.mid?.y).toBeCloseTo((rects.north.yMin + rects.north.yMax) / 2, 12);
        expect(north.half.y).toBeCloseTo((rects.north.yMax - rects.north.yMin) / 2, 12);
        disposeMaps(maps);
    });

    it("works out which sides tiles share from their rectangles when the files do not list them", () => {
        const heads = (["north", "south"] as const).map((name) => regionHead(`run-${name}`, tileFile(name, false))!);
        const [north, south] = arrangeRegions(heads);
        expect(north.set).toBe(south.set);
        expect(north.shared).toEqual({ south: RUN.overlap });
        expect(south.shared).toEqual({ north: RUN.overlap });
        // A patch that is not a tile is a set of its own, and so is a tile whose neighbour the planet does not list.
        const patch = regionHead("old", { centre: { latDeg: 20, lonDeg: 40 }, projection: { type: "stereographic", planeHalfExtent: 0.1 } })!;
        expect(arrangeRegions([patch, heads[0], heads[1]]).map((place) => place.set)).toEqual([0, 1, 1]);
        expect(arrangeRegions([heads[0]])).toEqual([{ set: 0, shared: {} }]);
    });

    it("leaves no tile waiting for a neighbour that is not there: its shared side fades like any other", async () => {
        serve(["run-north"]);
        const [north] = await loadTiles(["run-north"]);
        expect(north.shared?.toArray()).toEqual([0, 0, 0, 0]);
        // The side the file left unfaded, for the tile that is not there, fades over the run's own fade.
        expect(north.sides?.z).toBeCloseTo((2 * RUN.fade) / RUN.rows, 9);
    });

    it("shares the overlap between the tiles so that their weights add up to one, and fades only their outer sides", async () => {
        serve(["run-north", "run-south"]);
        const tiles = await loadTiles();
        // Across the overlap, at every place from west to east: the shares add up to one, the north tile's grows
        // from nothing at its southern edge, and the south tile's falls to nothing at its northern edge.
        const [bottom, top] = [rects.north.yMin, rects.south.yMax];
        let before = -1;
        for (let k = 0; k <= 40; k++) {
            const y = bottom + ((top - bottom) * k) / 40;
            for (const x of [-0.15, 0, 0.1]) {
                const { weights, total } = regionWeights(tiles, onPlane(x, y));
                expect(total).toBeCloseTo(1, 9);
                expect(weights[0] + weights[1]).toBeCloseTo(1, 9);
                if (x === 0) {
                    expect(weights[0]).toBeGreaterThanOrEqual(before - 1e-12);
                    before = weights[0];
                }
            }
        }
        expect(regionWeights(tiles, onPlane(0, bottom)).weights[0]).toBeCloseTo(0, 9);
        expect(regionWeights(tiles, onPlane(0, top)).weights[1]).toBeCloseTo(0, 9);
        // In each tile away from the overlap, that tile alone; the fade to the planet only at the run's outer edges.
        expect(regionWeights(tiles, onPlane(0, 0.15)).weights).toEqual([1, 0]);
        expect(regionWeights(tiles, onPlane(0, -0.15)).weights).toEqual([0, 1]);
        const fadeWidth = RUN.fade * perPixel;
        const inside = RUN.half - fadeWidth / 2;
        expect(regionWeights(tiles, onPlane(0, inside)).total).toBeCloseTo(0.5, 9);
        expect(regionWeights(tiles, onPlane(-inside, 0)).total).toBeCloseTo(0.5, 9);
        expect(regionWeights(tiles, onPlane(0, RUN.half + 0.01)).total).toBe(0);
        // Where an outer side runs through the overlap, the two tiles fade there as one.
        const corner = regionWeights(tiles, onPlane(inside, 0));
        expect(corner.total).toBeCloseTo(0.5, 9);
        expect(corner.weights[0]).toBeCloseTo(0.25, 9);
    });

    it("finds the ground under a place across the join, from whichever tile's mesh it is on", async () => {
        serve(["run-north", "run-south"]);
        const tiles = await loadTiles();
        const light = { direction: new THREE.Vector3(1, 0, 0), sun: new THREE.Color(1, 1, 1), ambient: new THREE.Color(1, 1, 1) };
        const picture = () => Object.assign(new THREE.Texture(), { image: { width: 1024, height: 512 } });
        const made = (regions: RegionPatch[]) => {
            const heights = { data: new Uint8ClampedArray(360 * 180 * 4), width: 360, height: 180 };
            const maps: PlanetMaps = { diffuse: null, displacement: picture(), normal: null, roughness: null, emissive: null, clouds: null, cloudsNormal: null, cloudsDetail: null, heights, regions };
            return buildPlanet({ id: "nowhere", radius: 3 }, { name: "Nowhere", config: { DisplacementScale: 0.4, DisplacementBias: 0.2, CloudsSize: 7 } }, maps, light);
        };
        const both = made(tiles);
        const peak = latLon(onPlane(PEAK.x, PEAK.y));
        const north = latLon(onPlane(0, 0.02));
        // From a place on the north tile's side of the join, the peak on the south tile is in reach at five degrees
        // and not at two; a planet with the north tile alone has no peak there to find.
        const atPeak = both.groundTop(peak.lat, peak.lon, 0.1 * DEG);
        expect(both.groundTop(north.lat, north.lon, 5 * DEG)).toBeCloseTo(atPeak, 9);
        expect(both.groundTop(north.lat, north.lon, 2 * DEG)).toBeLessThan(atPeak);
        expect(made([tiles[0]]).groundTop(north.lat, north.lon, 5 * DEG)).toBeLessThan(atPeak);
        // In the overlap both tiles' meshes stand at the same height: what is found there is the same from either.
        const inOverlap = latLon(onPlane(0.1, 0));
        expect(made([tiles[0]]).groundTop(inOverlap.lat, inOverlap.lon, 0.3 * DEG)).toBeCloseTo(made([tiles[1]]).groundTop(inOverlap.lat, inOverlap.lon, 0.3 * DEG), 9);
    });
});
