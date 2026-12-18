// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A region patch: a square of a planet's surface with its own, much finer normal map, for the one place the close
// shots look at. A whole-planet map 8192 wide has about one pixel for each screen pixel on the far ground of the
// landing shot and a third of that near the bottom of the frame; a 4096 patch over thirty degrees has six times as
// many.
//
// Patches are made beforehand and live in the planet's folder:
//     <planet>/regions/<name>/region.json
//     <planet>/regions/<name>/normal.png
// with planet.json listing the names under "regions".
//
// The patch is a stereographic projection centred on the region. For a unit direction d on the planet, with c the
// centre's direction and e, n the east and north unit vectors at the centre:
//     X = 2 (d . e) / (1 + d . c)        Y = 2 (d . n) / (1 + d . c)
// and the patch covers -halfX..halfX and -halfY..halfY (a square patch has the two the same; one shaped like the ground the landing view shows is twice as wide as deep). It is conformal, so at every point the patch's X and Y run along two
// perpendicular, equally scaled directions on the ground, which makes the tangent frame for its normal map exact:
//     east there  = e - (X / 2) (c + d)        north there = n - (Y / 2) (c + d)
// The surface shader works this out per pixel, in the planet mesh's own axes, and replaces the whole-planet normal
// with the patch's inside the patch, fading between them at its border and as the camera pulls away.
//
// A patch may also carry a colour map (colour.png: the artist's colour resampled to the patch, with fine detail
// drawn from the same terrain as the normals). It replaces the planet's own colour in the same way, before the
// planet's cloud shadows and ground fog are laid over it.
//
// And it may carry the region as a finished mesh (mesh.bin): a fine grid with the ground height at every
// vertex. The planet's ball has a vertex every 1.4 degrees at best, about a thousand across a 32 degree region,
// raised by the planet's own height map, so on the ball a patch is only ever a picture of terrain laid over a
// shape that is not it. The mesh is in this file's own terms (unit directions in the mesh's axes, places on the
// planet's whole-planet maps, heights on the planet's height map's scale): it is drawn with the planet's own
// material, raised exactly as the ball is, and the ball is left out underneath it.
//
// The mesh file comes in one of two forms. As heights alone ("form": "heights"), it is one number a vertex: the
// grid is regular, so where each vertex is, where it falls on the planet's maps and which three make a triangle
// all follow from the patch itself and are worked out here (see regionGeometryFromHeights). That is a sixteenth
// of the size of the other form, which has every one of those written out and is used as it arrives.

import * as THREE from "three";
import { plainPath } from "../../paths";
import { mainThreadDecoder } from "./decode";
import type { PlanetDecoder } from "./decode";
import { STRIP_PIXELS, closeStrips, stripTexture } from "./strips";

/** The parts of the tool's region.json that are read here. */
export interface RegionFile {
    format?: string;
    centre: { latDeg: number; lonDeg: number };
    /** The pictures' size. A square patch from before patches could be wide has `pixels` alone. */
    pixels?: number;
    pixelsWide?: number;
    pixelsHigh?: number;
    /** Half the patch's width and height on the projection plane; a square one from before has `planeHalfExtent` alone. */
    projection: { type: string; planeHalfExtent?: number; planeHalfExtents?: [number, number] };
    normal?: { file?: string; green?: string };
    colour?: { file?: string } | null;
    edgeBlend?: { pixels?: number };
    mesh?: RegionMeshFile | RegionMeshHeights | null;
    /** Where the patch is water, if the tool marked it: a channel of one of the patch's pictures. */
    water?: { file?: string; channel?: string } | null;
}

/** Where each part of a region's mesh file is. All little-endian, written by the tool with these offsets. */
export interface RegionMeshFile {
    file?: string;
    vertices: number;
    indices: number;
    /** float32 x 3: unit direction in the planet mesh's axes. */
    position: { byteOffset: number };
    /** float32 x 2: the place on the planet's whole-planet maps. */
    uv: { byteOffset: number };
    /** float32: ground height on the scale of the planet's own height map. */
    height: { byteOffset: number };
    /**
     * float32 x 2, for ground made taller here with no rebake: the height the vertex gains for each extra "times as
     * tall", and the share of that exaggeration it takes (0 at the border and at or below the datum, 1 inside).
     */
    rise: { byteOffset: number };
    /** How tall the tool was showing the ground when it sent this: where the height scale starts. */
    heightScale?: number;
    /** uint32: triangles, counter-clockwise seen from outside. */
    index: { byteOffset: number };
}

/**
 * A region's mesh as heights alone: a regular grid over the patch, `quadsAcross` squares west to east and
 * `quadsDown` north to south, with one float32 a vertex, row by row from the north-west corner.
 */
export interface RegionMeshHeights {
    file?: string;
    form: "heights";
    quadsAcross: number;
    quadsDown: number;
    /** float32: ground height on the scale of the planet's own height map. */
    height: { byteOffset: number };
    /** The width of the border's fade in the patch's pixels, for the rise; the patch's own edge blend when absent. */
    featherPixels?: number;
    /** The level above which ground is made taller: nothing at or below it rises. */
    tallerAbove?: number;
    /** How tall the tool was showing the ground when it sent this: where the height scale starts. */
    heightScale?: number;
}

/** The patch a mesh sent as heights lies on: what places its vertices. */
export interface RegionGrid {
    centre: { latDeg: number; lonDeg: number };
    /** Half the patch's width (x) and half its height (y) on the projection plane. */
    half: { x: number; y: number };
    /** The size of the patch's pictures, which the border's fade is measured in. */
    pixelsWide: number;
    pixelsHigh: number;
    /** The width of the border's fade, in those pixels. */
    featherPixels: number;
}

export interface RegionAxes {
    centre: THREE.Vector3;
    east: THREE.Vector3;
    north: THREE.Vector3;
}

export interface RegionPatch extends RegionAxes {
    name: string;
    /** The patch's normal map. */
    texture: THREE.Texture;
    /** The patch's colour map, if it has one. */
    colour: THREE.Texture | null;
    /** Half the patch's width (x) and half its height (y) on the projection plane. */
    half: THREE.Vector2;
    /** Width of the fade at the patch's border, as a share of the way from its middle to its edge. */
    feather: THREE.Vector2;
    /** Whether the normal map's green channel leans north (as three expects) or south. */
    greenNorth: boolean;
    /** The region as its own fine mesh, if the patch came with one. */
    mesh?: THREE.BufferGeometry | null;
    /** How many times as tall the mesh's ground stands, as the patch asks; 1 is the planet's own scale. */
    heightScale?: number;
    /** The radius of the planet's ball in its mesh's own units: where the shader puts the region mesh's vertices. */
    radius?: number;
    /** Whether the normal map's fourth channel says where the patch is water. */
    water?: boolean;
}

/**
 * How a region's water looks. A planet is seen from so far off that nothing on its seas can be a wave, a ripple or
 * a patch of wind the size of a lake: any of those reads as noise laid over the picture. What does show from that
 * far is that water is flat and smooth where land is not. So it is one even surface: it shines where the sun
 * glances off it, and it mirrors the sky more and more towards the horizon. Nothing on it moves on its own. The
 * only unevenness is in how sharp the sun's glint is, in swells of weather a tenth of the planet across that take
 * minutes to shift, and that shows only inside the glint itself.
 *
 * One more thing shows from orbit, and without it a lake is a flat shape filled with one colour: water is paler
 * near its shores, where it is shallow, and darker in the middle. That is not a pattern laid over it but its own
 * shape: it follows the shoreline, at the size of the lake, and does not move. How far a place is from the shore
 * is read from the same picture that says where the water is, looked at much more coarsely.
 */
/**
 * How matt the ground inside a region is, at the least. The planet's own roughness map has dry ground fairly glossy
 * (0.36 to 0.5 on the home planet's hills), which is harmless on the ball's gentle shading. A region's shading is
 * far steeper, and steeper again when its ground is made taller, so its sun-facing slopes turned the sun straight
 * at the eye and showed as white streaks that read as snow. Land is not polished: inside a region it is at least
 * this rough, so slopes are lit and shaded and do not flash. Water is smoothed afterwards and is not held to this.
 */
export const LAND = { matt: 0.94 };

export const WATER = {
    /** Roughness of the calmest and of the most wind-ruffled water. Land is 1 or whatever its roughness map says. */
    calm: 0.26,
    ruffled: 0.4,
    /** How much of the sun's shine water keeps, as a multiple of the little the land is left with. */
    shine: 3,
    /** How bright the sky's reflection is at the horizon, as a share of the sun's light. The same for all water. */
    sheen: 0.06,
    /** How many of the weather's swells fit in one planet radius: each is about a tenth of the way round the planet. */
    patches: 5,
    /** How fast they travel, in swells a second, and how fast they change shape as they go. */
    travel: 0.004,
    change: 0.003,
    /** The colour of shallow water under the sun, linear. Deep water is the artist's own paint, which is near black. */
    shallow: [0.02, 0.085, 0.072] as const,
    /** How much of that the water right at a shore takes. */
    shallowStrength: 0.5,
    /** How much of the sky's sheen the open, deep water keeps: a little less, so the middle of a lake reads deep. */
    deepSheen: 0.8,
    /**
     * How coarsely the water picture is read to tell shore from open water: as if it were this many pixels wide,
     * and again at a quarter of that. A place is open water when both say water all round.
     */
    shoreRead: 256,
};
/**
 * Which two of a water picture's smaller copies (its mipmaps) to read for how far a place is from the shore: the
 * ones WATER.shoreRead pixels wide and a quarter of that, whatever size the picture itself is.
 */
export function shoreLevels(texture: THREE.Texture): [number, number] {
    const width = Number((texture.image as { width?: number } | null | undefined)?.width) || 8192;
    const fine = Math.max(0, Math.log2(width / WATER.shoreRead));
    return [fine, fine + 2];
}

/** On the ball, the height attribute a region's mesh carries says "not the region's mesh" with this. */
export const NOT_REGION_MESH = -1;

const RAD = Math.PI / 180;
/** A patch's pictures are taken at the size they were made; this is only the widest a graphics card is asked to hold. */
const MAX_PATCH_WIDTH = 16384;
/** Camera distances from the planet's centre, in its radii: the patch shows fully inside the first, not at all beyond the second. */
const FADE_NEAR = 1.9;
const FADE_FAR = 3.2;

/**
 * The direction of a place in the planet mesh's own axes, before the mesh is turned to the rig's. A sphere's
 * texture runs u = (lon + 180) / 360 around it, which three lays out as below.
 */
export function meshDirection(latDeg: number, lonDeg: number): THREE.Vector3 {
    const lat = latDeg * RAD;
    const lon = lonDeg * RAD;
    return new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon));
}

/** The centre's direction and the east and north unit vectors there, in the planet mesh's own axes. */
export function regionAxes(latDeg: number, lonDeg: number): RegionAxes {
    const lat = latDeg * RAD;
    const lon = lonDeg * RAD;
    return {
        centre: meshDirection(latDeg, lonDeg),
        east: new THREE.Vector3(-Math.sin(lon), 0, -Math.cos(lon)),
        north: new THREE.Vector3(-Math.sin(lat) * Math.cos(lon), Math.cos(lat), Math.sin(lat) * Math.sin(lon)),
    };
}

/**
 * Where a direction falls on a patch: x and y from -1 (west, south edge) to 1 (east, north edge), and whether that
 * is on the patch at all. The same sums as the shader's, for tests and for anything placing things by hand.
 */
export function regionPoint(axes: RegionAxes, half: { x: number; y: number }, direction: THREE.Vector3): { x: number; y: number; inside: boolean } {
    const d = direction.clone().normalize();
    const towards = d.dot(axes.centre);
    const w = Math.max(1 + towards, 1e-3);
    const x = (2 * d.dot(axes.east)) / w / half.x;
    const y = (2 * d.dot(axes.north)) / w / half.y;
    return { x, y, inside: towards > 0 && Math.abs(x) <= 1 && Math.abs(y) <= 1 };
}

/** How much of the patch shows from a camera this many planet radii from the planet's centre. */
export function regionFade(distance: number): number {
    const t = Math.min(1, Math.max(0, (distance - FADE_NEAR) / (FADE_FAR - FADE_NEAR)));
    return 1 - t * t * (3 - 2 * t);
}

/** One of a patch's maps as a texture, decoded off the main thread where the decoder has a worker (see decode.ts). */
async function patchTexture(blob: Blob, colorSpace: THREE.ColorSpace, anisotropy: number, decoder: PlanetDecoder): Promise<THREE.Texture> {
    // Flipped as it decodes, like the planet's own maps: the image's top row, the patch's north edge, is v = 1. Not
    // premultiplied, and its values left exactly as the file has them. In strips, as the planet's own maps are: a
    // patch's maps are as large as any of them, and sent whole each stops the frames for a tenth of a second.
    const decoded = await decoder.decode(blob, { limit: MAX_PATCH_WIDTH, raw: true, stripPixels: STRIP_PIXELS });
    // Seen at a shallow angle in the landing shot, so anisotropy matters as much here as on the planet's own maps.
    return stripTexture(decoded, { colorSpace, wrapS: THREE.ClampToEdgeWrapping, anisotropy });
}

/**
 * A region's mesh from the tool's file, as geometry. Null if the file is not what its description says.
 *
 * The file is used exactly as it arrives, with no pass over it: it is 56 MB for a mesh 1024 squares across, and
 * going over its three million position numbers here once cost 90 ms of one frame. Each array is a view of the
 * file's own bytes. A vertex's position is its unit direction, which is also its normal, so the two are the same
 * array, sent to the graphics card once. The surface shader puts the vertex at the planet's radius and raises it
 * by the height beside it (see patchRegion), as it raises the ball by the planet's height map.
 */
export function regionGeometry(buffer: ArrayBuffer, file: RegionMeshFile): THREE.BufferGeometry | null {
    const { vertices, indices } = file;
    const offsets = [file.position?.byteOffset, file.uv?.byteOffset, file.height?.byteOffset, file.rise?.byteOffset, file.index?.byteOffset];
    const whole = (n: number | undefined): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
    if (!whole(vertices) || !whole(indices) || vertices < 3 || indices < 3 || indices % 3 !== 0 || !offsets.every((offset) => whole(offset) && offset % 4 === 0)) return null;
    const [positionAt, uvAt, heightAt, riseAt, indexAt] = offsets as number[];
    const fits = (offset: number, count: number) => offset + count * 4 <= buffer.byteLength;
    if (!fits(positionAt, vertices * 3) || !fits(uvAt, vertices * 2) || !fits(heightAt, vertices) || !fits(riseAt, vertices * 2) || !fits(indexAt, indices)) return null;
    const directions = new THREE.BufferAttribute(new Float32Array(buffer, positionAt, vertices * 3), 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", directions);
    // The ball's normals: straight out. The patch's normal map carries the slopes, as it does on the ball.
    geometry.setAttribute("normal", directions);
    geometry.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(buffer, uvAt, vertices * 2), 2));
    geometry.setAttribute("regionHeight", new THREE.BufferAttribute(new Float32Array(buffer, heightAt, vertices), 1));
    geometry.setAttribute("regionRise", new THREE.BufferAttribute(new Float32Array(buffer, riseAt, vertices * 2), 2));
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(buffer, indexAt, indices), 1));
    // Never culled or picked by its bounds; this only spares three from working them out.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    return geometry;
}

/** The most squares across or down a mesh sent as heights may have: a file asking for more is not believed. */
const MAX_GRID_QUADS = 8192;
/** How many rows of vertices are worked out before the page gets a turn, so that no frame waits on the whole grid. */
const GRID_ROWS_A_TURN = 32;

const nextTurn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** The fade at a patch's border: 0 at the edge, 1 from `width` in, eased. The tool's own sum. */
function borderFade(distance: number, width: number): number {
    if (width <= 0) return 1;
    const t = Math.min(1, Math.max(0, distance / width));
    return t * t * (3 - 2 * t);
}

/**
 * A region's mesh from a file of heights alone, as the same geometry regionGeometry makes from a file that has
 * everything written out. Null if the file is not what its description says.
 *
 * The grid is regular on the patch's projection plane, so a vertex's direction is the patch's own projection
 * undone (the sums of regionPoint the other way round), its place on the planet's maps is that direction's
 * latitude and longitude, and the triangles are two to a square. The rise is the height above `tallerAbove`,
 * faded out at the border exactly as the tool fades it.
 *
 * It is a few million sums, so it is done some rows at a time with the page given a turn in between
 * (`pause`): the region is on its way in anyway, and no frame waits on all of it.
 */
export async function regionGeometryFromHeights(buffer: ArrayBuffer, file: RegionMeshHeights, grid: RegionGrid, pause: () => Promise<void> = nextTurn): Promise<THREE.BufferGeometry | null> {
    const { quadsAcross, quadsDown } = file;
    const heightAt = file.height?.byteOffset;
    const count = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_GRID_QUADS;
    if (!count(quadsAcross) || !count(quadsDown) || typeof heightAt !== "number" || !Number.isInteger(heightAt) || heightAt < 0 || heightAt % 4 !== 0) return null;
    const side = quadsAcross + 1;
    const sideDown = quadsDown + 1;
    const vertices = side * sideDown;
    if (heightAt + vertices * 4 > buffer.byteLength) return null;
    const { half, pixelsWide, pixelsHigh } = grid;
    if (!(half.x > 0) || !(half.y > 0) || !(pixelsWide > 0) || !(pixelsHigh > 0) || !Number.isFinite(grid.centre.latDeg) || !Number.isFinite(grid.centre.lonDeg)) return null;

    const heights = new Float32Array(buffer, heightAt, vertices);
    const directions = new Float32Array(vertices * 3);
    const uvs = new Float32Array(vertices * 2);
    const rise = new Float32Array(vertices * 2);
    const { centre, east, north } = regionAxes(grid.centre.latDeg, grid.centre.lonDeg);
    const centreLon = grid.centre.lonDeg * RAD;
    const feather = Number.isFinite(file.featherPixels) ? (file.featherPixels as number) : grid.featherPixels;
    // As a float32, which is what the tool compared the heights with: ground exactly at the datum must not rise.
    const datum = Math.fround(Number.isFinite(file.tallerAbove) ? (file.tallerAbove as number) : 0);
    const turn = 2 * Math.PI;

    for (let j = 0; j < sideDown; j++) {
        if (j > 0 && j % GRID_ROWS_A_TURN === 0) await pause();
        const y = (1 - (2 * j) / quadsDown) * half.y;
        // The vertex's place in the patch's pixels: pixel centres are at whole numbers, the edge half a pixel out.
        const py = (j / quadsDown) * pixelsHigh - 0.5;
        const fadeDown = borderFade(Math.min(py, pixelsHigh - 1 - py), feather);
        for (let i = 0; i < side; i++) {
            const v = j * side + i;
            const x = ((2 * i) / quadsAcross - 1) * half.x;
            // The stereographic projection undone: the direction that regionPoint puts at (x, y).
            const r2 = x * x + y * y;
            const k = 1 / (4 + r2);
            const a = (4 - r2) * k;
            const b = 4 * k;
            const dx = a * centre.x + b * (x * east.x + y * north.x);
            const dy = a * centre.y + b * (x * east.y + y * north.y);
            const dz = a * centre.z + b * (x * east.z + y * north.z);
            directions[v * 3] = dx;
            directions[v * 3 + 1] = dy;
            directions[v * 3 + 2] = dz;
            // Longitude within half a turn of the centre's, so u never jumps across the region.
            const lat = Math.asin(Math.min(1, Math.max(-1, dy)));
            let around = Math.atan2(-dz, dx) - centreLon;
            around -= turn * Math.round(around / turn);
            uvs[v * 2] = (centreLon + around + Math.PI) / turn;
            uvs[v * 2 + 1] = (lat + Math.PI / 2) / Math.PI;
            const px = (i / quadsAcross) * pixelsWide - 0.5;
            const inside = borderFade(Math.min(px, pixelsWide - 1 - px), feather) * fadeDown;
            const above = Math.max(heights[v] - datum, 0);
            rise[v * 2] = inside * above;
            rise[v * 2 + 1] = above > 0 ? inside : 0;
        }
    }

    const indices = new Uint32Array(quadsAcross * quadsDown * 6);
    for (let j = 0; j < quadsDown; j++) {
        if (j > 0 && j % (GRID_ROWS_A_TURN * 4) === 0) await pause();
        for (let i = 0; i < quadsAcross; i++) {
            const nw = j * side + i;
            const sw = nw + side;
            const at = (j * quadsAcross + i) * 6;
            // North is up and east to the right seen from outside, so these run counter-clockwise.
            indices[at] = nw;
            indices[at + 1] = sw;
            indices[at + 2] = nw + 1;
            indices[at + 3] = nw + 1;
            indices[at + 4] = sw;
            indices[at + 5] = sw + 1;
        }
    }

    const position = new THREE.BufferAttribute(directions, 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", position);
    // The ball's normals: straight out. The patch's normal map carries the slopes, as it does on the ball.
    geometry.setAttribute("normal", position);
    geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geometry.setAttribute("regionHeight", new THREE.BufferAttribute(heights, 1));
    geometry.setAttribute("regionRise", new THREE.BufferAttribute(rise, 2));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    // Never culled or picked by its bounds; this only spares three from working them out.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    return geometry;
}

/** Free a patch's textures and its mesh. */
export function disposeRegion(region: RegionPatch): void {
    region.mesh?.dispose();
    for (const texture of [region.texture, region.colour]) {
        if (!texture) continue;
        (texture.image as { close?: () => void } | null)?.close?.();
        // Strips not yet sent hold their pictures until closed.
        closeStrips(texture);
        texture.dispose();
    }
}

/** Load a region from `<folder>regions/<name>/`. Null, with a warning, if it is missing or not one this reads. */
export async function loadRegion(folder: string, name: string, anisotropy = 4, radius = 1, decoder: PlanetDecoder = mainThreadDecoder): Promise<RegionPatch | null> {
    if (!plainPath(name) || name.includes("/")) {
        console.warn(`Planet region "${name}" is not a plain folder name, so it was not loaded.`);
        return null;
    }
    const base = `${folder}regions/${name}/`;
    const response = await fetch(`${base}region.json`, { cache: "no-store" });
    if (!response.ok) {
        console.warn(`No planet region at ${base}region.json.`);
        return null;
    }
    const data = (await response.json()) as RegionFile;
    const extents = data.projection?.planeHalfExtents ?? [data.projection?.planeHalfExtent ?? 0, data.projection?.planeHalfExtent ?? 0];
    const [halfX, halfY] = [Number(extents[0]), Number(extents[1])];
    if (data.projection?.type !== "stereographic" || !(halfX > 0) || !(halfY > 0) || !Number.isFinite(data.centre?.latDeg) || !Number.isFinite(data.centre?.lonDeg)) {
        console.warn(`The planet region at ${base} is not a stereographic patch with a centre, so it was not loaded.`);
        return null;
    }
    const fileName = data.normal?.file ?? "normal.png";
    if (!plainPath(fileName) || fileName.includes("/")) {
        console.warn(`Planet region normal map "${fileName}" is not a plain file name, so the region was not loaded.`);
        return null;
    }
    const file = await fetch(base + fileName, { cache: "no-store" });
    if (!file.ok) {
        console.warn(`No planet region normal map at ${base}${fileName}.`);
        return null;
    }
    const texture = await patchTexture(await file.blob(), THREE.NoColorSpace, anisotropy, decoder);

    // The colour map is optional: a patch without one keeps the planet's own colour.
    let colour: THREE.Texture | null = null;
    const colourName = data.colour?.file;
    if (colourName) {
        if (!plainPath(colourName) || colourName.includes("/")) {
            console.warn(`Planet region colour map "${colourName}" is not a plain file name, so it was not loaded.`);
        } else {
            try {
                const colourFile = await fetch(base + colourName, { cache: "no-store" });
                if (colourFile.ok) colour = await patchTexture(await colourFile.blob(), THREE.SRGBColorSpace, anisotropy, decoder);
            } catch (error) {
                console.warn(`The planet region colour map at ${base}${colourName} could not be read; the patch keeps the planet's colour.`, error);
            }
        }
    }

    const width = (texture.image as ImageBitmap).width;
    const height = (texture.image as ImageBitmap).height;
    const pixelsWide = Number(data.pixelsWide ?? data.pixels) > 0 ? Number(data.pixelsWide ?? data.pixels) : width;
    const pixelsHigh = Number(data.pixelsHigh ?? data.pixels) > 0 ? Number(data.pixelsHigh ?? data.pixels) : height;
    // The border's fade is the same number of pixels on all four sides, so a different share of each half-extent.
    const blend = data.edgeBlend?.pixels ?? Math.min(pixelsWide, pixelsHigh) * 0.08;

    // The mesh is optional too: without one the patch is laid over the planet's ball.
    let mesh: THREE.BufferGeometry | null = null;
    const meshName = data.mesh?.file;
    if (data.mesh && meshName) {
        if (!plainPath(meshName) || meshName.includes("/")) {
            console.warn(`Planet region mesh "${meshName}" is not a plain file name, so it was not loaded.`);
        } else {
            try {
                const meshFile = await fetch(base + meshName, { cache: "no-store" });
                if (meshFile.ok) {
                    const bytes = await meshFile.arrayBuffer();
                    const grid: RegionGrid = { centre: data.centre, half: { x: halfX, y: halfY }, pixelsWide, pixelsHigh, featherPixels: blend };
                    mesh = "form" in data.mesh && data.mesh.form === "heights" ? await regionGeometryFromHeights(bytes, data.mesh, grid) : regionGeometry(bytes, data.mesh as RegionMeshFile);
                }
                if (!mesh) console.warn(`The planet region mesh at ${base}${meshName} is missing or is not what region.json describes; the patch is shown on the planet's ball.`);
            } catch (error) {
                console.warn(`The planet region mesh at ${base}${meshName} could not be read; the patch is shown on the planet's ball.`, error);
            }
        }
    }

    const share = (pixels: number) => Math.min(0.9, Math.max(0.02, (2 * blend) / pixels));
    return {
        name,
        texture,
        colour,
        ...regionAxes(data.centre.latDeg, data.centre.lonDeg),
        half: new THREE.Vector2(halfX, halfY),
        feather: new THREE.Vector2(share(pixelsWide), share(pixelsHigh)),
        greenNorth: !/south/i.test(data.normal?.green ?? ""),
        mesh,
        radius,
        water: data.water?.channel === "alpha" && (data.water.file ?? fileName) === fileName,
        heightScale: Number.isFinite(data.mesh?.heightScale) ? Math.max(0, data.mesh?.heightScale ?? 1) : 1,
    };
}

/**
 * What tells one patch's shader from another's: a patch with a colour map, a mesh or water gets lines the others do
 * not. For the planet's material to give three, which must not hand one of these the program built for another.
 */
export function regionProgramKey(region: RegionPatch): string {
    return `planet-region${region.colour ? "-colour" : ""}${region.mesh ? "-mesh" : ""}${region.water ? "-water" : ""}`;
}

interface Shader {
    uniforms: Record<string, THREE.IUniform>;
    vertexShader: string;
    fragmentShader: string;
}

function swap(source: string, find: string, put: string): string {
    if (!source.includes(find)) throw new Error(`Planet region shader: expected to find "${find}". The installed three or the vendored renderer has changed.`);
    return source.replace(find, () => put);
}

const VERTEX_PARS = `
varying vec3 vRegionDirection;`;

// The mesh's own position, before the terrain is raised: its direction is the place on the planet.
const VERTEX_MAIN = `
vRegionDirection = position;`;

// With a region mesh, both it and the ball carry a height: the mesh its baked ground height, the ball NOT_REGION_MESH.
const VERTEX_PARS_MESH = `
attribute float regionHeight;
attribute vec2 regionRise;
uniform float uRegionHeightScale;
uniform float uRegionRadius;
varying float vRegionMesh;
varying float vRegionRise;`;

// Just after the ball has been raised by the planet's height map: the region's mesh is raised by its own height
// instead, on the same scale, so the two surfaces meet where the patch's heights run back into the planet's. The
// height scale makes its ground that many times as tall: each vertex carries what it gains for that (nothing at
// the border, where it must still meet the ball), so it is one multiply here and the mesh never needs baking again.
// The region mesh's own position is a unit direction, as its file has it: it is put at the ball's radius here.
const VERTEX_RAISE_MESH = `
vRegionMesh = step(-0.5, regionHeight);
vRegionRise = regionRise.y;
if (regionHeight > -0.5) {
    float regionLift = 0.0;
#ifdef USE_DISPLACEMENTMAP
    regionLift = (regionHeight + (uRegionHeightScale - 1.0) * regionRise.x) * displacementScale + displacementBias;
#endif
    transformed = position * (uRegionRadius + regionLift);
}`;

const FRAGMENT_PARS_MESH = `
uniform float uRegionMeshShown;
uniform float uRegionHeightScale;
varying float vRegionMesh;
varying float vRegionRise;`;

const FRAGMENT_PARS_WATER = `
uniform vec2 uRegionWaterRough;
uniform vec2 uRegionWaterLight;
uniform vec3 uRegionWaterWind;
uniform vec4 uRegionWaterDepth;
uniform vec3 uRegionWaterShallow;`;

// How much of this pixel is water, and how ruffled the weather has it here and now: 0 calm, 1 ruffled. One broad,
// soft swell of noise over the patch's own plane, far larger than any lake and very slow. It is used for the
// sharpness of the sun's glint and for nothing else: see WATER.
const FRAGMENT_WATER_PLACE = `
float regionWaterHere = texture2D(uRegionNormal, regionUv).a;
float regionWater = regionWaterHere * regionWeight;
float regionRuffle = 0.5 + 0.5 * snoise(vec3(regionPlane * uRegionWaterWind.x + vec2(1.0, 0.35) * time * uRegionWaterWind.y, time * uRegionWaterWind.z));
// How open the water is here: the same picture read much more coarsely, twice, is 1 well out from any shore and
// falls towards one. Shallow is the other end of that, and only ever on water.
float regionOpen = 0.5 * (textureLod(uRegionNormal, regionUv, uRegionWaterDepth.x).a + textureLod(uRegionNormal, regionUv, uRegionWaterDepth.y).a);
float regionShallow = regionWater * (1.0 - smoothstep(0.5, 0.97, regionOpen));
`;

// Shallow water is paler and greener than deep: its colour under the sun, so the night side stays dark.
const FRAGMENT_WATER_SHALLOWS = `
diffuseColor.rgb = mix(diffuseColor.rgb, uRegionWaterShallow, regionShallow * uRegionWaterDepth.z);
`;

// Inside the patch the ground is at least this matt, whatever the planet's roughness map says: see LAND. Faded
// with the patch, so the planet's own roughness is back by the patch's border and when the patch is not shown.
const FRAGMENT_LAND_MATT = `
roughnessFactor = max(roughnessFactor, uRegionMatt * regionWeight);
`;

// Water is smooth where land is rough.
const FRAGMENT_WATER_SMOOTH = `
roughnessFactor = mix(roughnessFactor, mix(uRegionWaterRough.x, uRegionWaterRough.y, regionRuffle), regionWater);
`;

// And flat: whatever the sea bed does, the surface has no slope.
const FRAGMENT_WATER_FLAT = `
    regionN.xy *= 1.0 - regionWaterHere;`;

// The planet's surface keeps only a little of the sun's shine, so that dry ground does not bleach. Water keeps it.
const FRAGMENT_WATER_SHINE = `
reflectedLight.directSpecular *= mix(1.0, uRegionWaterLight.x, regionWater);`;

// Water mirrors the sky, the more the more it is looked along: on the day side, a pale sheen towards the horizon
// in the colour of the planet's air. Even over all the water: nothing is laid on it that could read as a pattern.
const FRAGMENT_WATER_SKY = `
{
    float regionGlance = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 5.0);
    float regionDay = smoothstep(-0.05, 0.3, dot(normalize(vWorldNormal), normalize(sunPosition)));
    float regionDeep = mix(uRegionWaterDepth.w, 1.0, regionShallow);
    outgoingLight += regionWater * uRegionWaterLight.y * regionDeep * (0.02 + 0.98 * regionGlance) * regionDay * uSurfaceGlowColor * uSunScale;
}
`;

// Ground made taller is steeper by as much, and the patch's normal map was made for it at its own height.
const FRAGMENT_STEEPEN_MESH = `
    regionN.xy *= 1.0 + (uRegionHeightScale - 1.0) * vRegionRise;`;

// The ball is left out under the region's mesh, which is finer and can be lower than it. Only inside the border's
// fade: across the outer half of it both are drawn, so no gap can open between them, and there they are the same
// ground with the same maps on it.
const FRAGMENT_LEAVE_OUT_BALL = `
if (uRegionMeshShown > 0.5 && vRegionMesh < 0.5 && regionTowards > 0.0 && regionEdge.x * regionEdge.y > 0.5) discard;
`;

const FRAGMENT_PARS = `
uniform sampler2D uRegionColour;
uniform sampler2D uRegionNormal;
uniform vec3 uRegionCentre;
uniform vec3 uRegionEast;
uniform vec3 uRegionNorth;
uniform vec2 uRegionHalf;
uniform vec2 uRegionFeather;
uniform float uRegionFade;
uniform vec2 uRegionScale;
uniform float uRegionMatt;
uniform mat3 normalMatrix;
varying vec3 vRegionDirection;`;

// Where this pixel is on the patch and how much of the patch shows there. Worked out once, where the planet's own
// colour has just been read, and used again for the normal further down.
const FRAGMENT_PLACE = `
vec3 regionD = normalize(vRegionDirection);
float regionTowards = dot(regionD, uRegionCentre);
// The far side of the planet would divide by nothing; it is masked out below anyway.
vec2 regionPlane = 2.0 * vec2(dot(regionD, uRegionEast), dot(regionD, uRegionNorth)) / max(1.0 + regionTowards, 0.001);
vec2 regionAt = regionPlane / uRegionHalf;
vec2 regionEdge = 1.0 - smoothstep(vec2(1.0 - uRegionFeather), vec2(1.0), abs(regionAt));
float regionWeight = step(0.0, regionTowards) * regionEdge.x * regionEdge.y * uRegionFade;
vec2 regionUv = clamp(regionAt * 0.5 + 0.5, 0.0, 1.0);
`;

// The patch's colour in place of the planet's, before the planet's cloud shadows and fog are laid over it.
const FRAGMENT_COLOUR = `
sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, texture2D(uRegionColour, regionUv).rgb, regionWeight);
`;

// After the planet's own normal map has been applied, and before anything is lit.
const FRAGMENT_MAIN = `
{
    // Sampled everywhere, so the graphics card can choose its level of detail; used only where the weight is not zero.
    vec3 regionN = texture2D(uRegionNormal, regionUv).xyz * 2.0 - 1.0;
    regionN.xy *= uRegionScale;/*region-steepen*//*region-water-flat*/
    vec3 regionSum = uRegionCentre + regionD;
    vec3 regionEastHere = uRegionEast - 0.5 * regionPlane.x * regionSum;
    vec3 regionNorthHere = uRegionNorth - 0.5 * regionPlane.y * regionSum;
    vec3 regionNormal = normalize(normalMatrix * (regionN.x * regionEastHere + regionN.y * regionNorthHere + regionN.z * regionD)) * faceDirection;
    normal = normalize(mix(normal, regionNormal, regionWeight));
}
`;

/**
 * Add a region patch to a planet's surface shader. Call after the surface's own patches. Returns the uniform that
 * fades the patch in and out (set it each frame from regionFade) and, for a patch with a mesh, the one that says
 * whether that mesh is being drawn (1) or the ball is to be drawn whole (0), and the one for how many times as
 * tall its ground stands.
 *
 * A patch with a mesh needs every geometry drawn with this shader to have `regionHeight` and `regionRise`
 * attributes: the region's mesh has its own, and the ball must be given NOT_REGION_MESH and nothing to gain.
 */
export function patchRegion(shader: Shader, region: RegionPatch, strength = 1): { fade: THREE.IUniform<number>; meshShown: THREE.IUniform<number>; heightScale: THREE.IUniform<number> } {
    const fade = { value: 1 };
    const meshShown = { value: region.mesh ? 1 : 0 };
    const heightScale = { value: region.heightScale ?? 1 };
    const uniforms = {
        uRegionColour: { value: region.colour },
        uRegionNormal: { value: region.texture },
        uRegionCentre: { value: region.centre },
        uRegionEast: { value: region.east },
        uRegionNorth: { value: region.north },
        uRegionHalf: { value: region.half },
        uRegionFeather: { value: region.feather },
        uRegionFade: fade,
        uRegionScale: { value: new THREE.Vector2(strength, region.greenNorth ? strength : -strength) },
        uRegionMatt: { value: LAND.matt },
    };
    Object.assign(shader.uniforms, uniforms);
    const withMesh = !!region.mesh;
    const withWater = !!region.water;
    if (withWater) {
        Object.assign(shader.uniforms, {
            uRegionWaterRough: { value: new THREE.Vector2(WATER.calm, WATER.ruffled) },
            uRegionWaterLight: { value: new THREE.Vector2(WATER.shine, WATER.sheen) },
            uRegionWaterWind: { value: new THREE.Vector3(WATER.patches, WATER.travel, WATER.change) },
            uRegionWaterDepth: { value: new THREE.Vector4(...shoreLevels(region.texture), WATER.shallowStrength, WATER.deepSheen) },
            uRegionWaterShallow: { value: new THREE.Vector3(...WATER.shallow) },
        });
    }
    if (withMesh) Object.assign(shader.uniforms, { uRegionMeshShown: meshShown, uRegionHeightScale: heightScale, uRegionRadius: { value: region.radius ?? 1 } });
    shader.vertexShader = swap(shader.vertexShader, "#include <common>", `#include <common>${VERTEX_PARS}${withMesh ? VERTEX_PARS_MESH : ""}`);
    shader.vertexShader = swap(shader.vertexShader, "#include <begin_vertex>", `#include <begin_vertex>${VERTEX_MAIN}`);
    if (withMesh) shader.vertexShader = swap(shader.vertexShader, "#include <displacementmap_vertex>", `#include <displacementmap_vertex>${VERTEX_RAISE_MESH}`);
    shader.fragmentShader = swap(shader.fragmentShader, "#include <common>", `#include <common>${FRAGMENT_PARS}${withMesh ? FRAGMENT_PARS_MESH : ""}${withWater ? FRAGMENT_PARS_WATER : ""}`);
    // The vendored renderer's own line, just after it has read the planet's colour map.
    const coloured = "diffuseColor *= sampledDiffuseColor;";
    shader.fragmentShader = swap(
        shader.fragmentShader,
        coloured,
        `${FRAGMENT_PLACE}${withMesh ? FRAGMENT_LEAVE_OUT_BALL : ""}${withWater ? FRAGMENT_WATER_PLACE : ""}${region.colour ? FRAGMENT_COLOUR : ""}${coloured}${withWater ? FRAGMENT_WATER_SHALLOWS : ""}`
    );
    shader.fragmentShader = swap(
        shader.fragmentShader,
        "#include <clearcoat_normal_fragment_begin>",
        `${FRAGMENT_MAIN.replace("/*region-steepen*/", withMesh ? FRAGMENT_STEEPEN_MESH : "").replace("/*region-water-flat*/", withWater ? FRAGMENT_WATER_FLAT : "")}#include <clearcoat_normal_fragment_begin>`
    );
    // After the surface has read its roughness: the patch's land made matt, then its water smooth.
    shader.fragmentShader = swap(shader.fragmentShader, "#include <metalnessmap_fragment>", `${FRAGMENT_LAND_MATT}${withWater ? FRAGMENT_WATER_SMOOTH : ""}#include <metalnessmap_fragment>`);
    if (withWater) {
        let fragment = shader.fragmentShader;
        // After the surface's own line that cuts the sun's shine down, whatever share it keeps.
        const cut = fragment.indexOf("reflectedLight.directSpecular *= shadowMask");
        const cutEnd = cut < 0 ? -1 : fragment.indexOf(";", cut);
        if (cutEnd < 0) throw new Error("Planet region shader: expected the surface's line that scales the sun's shine. The planet's own shader has changed.");
        fragment = `${fragment.slice(0, cutEnd + 1)}${FRAGMENT_WATER_SHINE}${fragment.slice(cutEnd + 1)}`;
        shader.fragmentShader = swap(fragment, "#include <opaque_fragment>", `${FRAGMENT_WATER_SKY}#include <opaque_fragment>`);
    }
    return { fade, meshShown, heightScale };
}
