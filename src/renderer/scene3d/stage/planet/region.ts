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
// with planet.json listing the names under "regions". Every region listed is drawn, up to MAX_REGIONS:
//   - Tiles of one run (see RegionTileFile) share the run's projection, each a rectangle of its plane, and overlap
//     by a band where they hold the same pixels. Across the band each tile's share falls from one to nothing towards
//     its edge, the shares always adding up to one; only the run's outer sides fade to the planet's own maps.
//   - Regions of different runs (a small, fine one inside a larger, coarser one, say) are drawn one over another:
//     one listed earlier shows over a later one, which shows only where the earlier fades out. Their meshes do
//     the same: a later one is left out under an earlier one. See regionWeights for the sums.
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
    /** The width of the fade to the planet's own maps at the border, in pixels; a tile has it on its outer sides only. */
    edgeBlend?: { pixels?: number; sides?: RegionSideWidths };
    mesh?: RegionMeshFile | RegionMeshHeights | null;
    /** Where the patch is water, if the tool marked it: a channel of one of the patch's pictures. */
    water?: { file?: string; channel?: string } | null;
    /** Present when the patch is one tile of a larger run: see RegionTileFile. */
    tile?: RegionTileFile | null;
}

/** The four sides of a patch, in the order the shader keeps them: west, east, south, north. */
export const REGION_SIDES = ["west", "east", "south", "north"] as const;
export type RegionSide = (typeof REGION_SIDES)[number];
/** A number of pixels for some of a patch's sides. */
export type RegionSideWidths = Partial<Record<RegionSide, number>>;

/**
 * One tile of a run the tool eroded as a whole and cut in pieces, each small enough to be a file of its own. The
 * file's `centre` and `projection` are the whole run's, so a place falls on the same spot of the projection's plane
 * in every tile; the tile is the rectangle `planeRect` of that plane, its pictures running u = (X - xMin) / (xMax -
 * xMin) across and v = (yMax - Y) / (yMax - yMin) down. Where two tiles overlap they hold the same pixels.
 */
export interface RegionTileFile {
    index?: number;
    /** How many tiles the run was cut into. */
    of?: number;
    name?: string;
    planeRect?: { xMin: number; xMax: number; yMin: number; yMax: number };
    /** The sides another tile overlaps: which side, that tile's folder name, and how many rows (or columns) deep. */
    overlaps?: { side?: string; withTile?: string; rows?: number; columns?: number }[];
    /** The fade to the planet's own maps on each side, in pixels: 0 on a side shared with another tile. */
    fadeSides?: RegionSideWidths;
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
    /** The middle of the patch on the projection plane: nothing (0, 0) but for a tile of a larger run. */
    mid?: { x: number; y: number };
    /** The size of the patch's pictures, which the border's fade is measured in. */
    pixelsWide: number;
    pixelsHigh: number;
    /** The width of the border's fade, in those pixels. */
    featherPixels: number;
    /** The sides the border's fade is on, when not all four: a tile's sides shared with another have none. */
    fadeSides?: Record<RegionSide, boolean>;
}

/**
 * How high a region mesh's ground can stand, on the scale of the planet's own height map: the greatest height any
 * vertex has, and the most any vertex gains for each extra "times as tall". Whatever stands over the ground (the
 * cloud layer: see look.ts) is kept clear of this.
 */
export interface RegionTop {
    height: number;
    rise: number;
}

/** The highest a region mesh's ground stands when it is drawn `scale` times as tall. Never under what is drawn. */
export function regionGroundTop(top: RegionTop, scale: number): number {
    // Made less tall, no vertex stands higher than the highest did; made taller, none gains more than the most.
    return top.height + Math.max(0, scale - 1) * top.rise;
}

/** The top of a mesh made here, which each of the two ways of making one works out as it goes. */
export function regionMeshTop(mesh: THREE.BufferGeometry | null | undefined): RegionTop | null {
    return (mesh?.userData.top as RegionTop | undefined) ?? null;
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
    /** How high the mesh's ground can stand. */
    meshTop?: RegionTop | null;
    /** The radius of the planet's ball in its mesh's own units: where the shader puts the region mesh's vertices. */
    radius?: number;
    /** Whether the normal map's fourth channel says where the patch is water. */
    water?: boolean;
    /**
     * The middle of the patch on its projection's plane: (0, 0), the projection's centre, but for a tile of a larger
     * run, whose projection is the run's (see RegionTileFile). `half` is then the tile's own.
     */
    mid?: THREE.Vector2;
    /**
     * The width of the fade at each side, west, east, south and north, as a share of the way from the patch's middle
     * to that edge: the border's fade on an outer side, the overlap with the next tile on a shared one. From
     * `feather` when not given.
     */
    sides?: THREE.Vector4;
    /** Which of those sides another tile overlaps (1) and which are the patch's outer border (0). None when not given. */
    shared?: THREE.Vector4;
    /** The patch's set: tiles of one run share one, and sets are drawn in this order, an earlier one over a later. */
    set?: number;
}

/** No more regions than this are drawn on one planet: each takes two of the surface shader's 16 texture units. */
export const MAX_REGIONS = 4;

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
export const LAND = {
    matt: 0.94,
    /**
     * The ball's own land, outside the patch, is held to the same matt floor, or a low sun behind the planet makes
     * its glossy dry ground a near-white sheet beside the patch's matt relief, with the patch's border a hard line
     * between them. The ball has no map of its water, only its roughness, where water is the smoothest (about 0.25
     * to 0.37 on the home planet) and land rougher (mostly 0.38 to 0.63): from the first of these to the second, a
     * roughness is taken as more and more surely land's and raised to the floor; below the first it is left glossy.
     */
    ballLand: [0.34, 0.4] as [number, number],
};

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
export function regionPoint(axes: RegionAxes, half: { x: number; y: number }, direction: THREE.Vector3, mid: { x: number; y: number } = { x: 0, y: 0 }): { x: number; y: number; inside: boolean } {
    const d = direction.clone().normalize();
    const towards = d.dot(axes.centre);
    const w = Math.max(1 + towards, 1e-3);
    const x = ((2 * d.dot(axes.east)) / w - mid.x) / half.x;
    const y = ((2 * d.dot(axes.north)) / w - mid.y) / half.y;
    return { x, y, inside: towards > 0 && Math.abs(x) <= 1 && Math.abs(y) <= 1 };
}

/** The direction at a place (x, y) of a projection's plane: the projection undone. */
export function planeDirection(axes: RegionAxes, x: number, y: number): THREE.Vector3 {
    const r2 = x * x + y * y;
    const a = (4 - r2) / (4 + r2);
    const b = 4 / (4 + r2);
    return axes.centre
        .clone()
        .multiplyScalar(a)
        .addScaledVector(axes.east, b * x)
        .addScaledVector(axes.north, b * y);
}

const smooth = (from: number, to: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
    return t * t * (3 - 2 * t);
};

/** A patch's place on the planet with everything that says how it is blended: what the shader and regionWeights read. */
interface RegionTile {
    patch: RegionPatch;
    /** Its place in the list, which names its uniforms. */
    index: number;
    set: number;
    mid: THREE.Vector2;
    sides: THREE.Vector4;
    shared: THREE.Vector4;
}

function regionTiles(regions: RegionPatch | readonly RegionPatch[]): { tiles: RegionTile[]; sets: RegionTile[][] } {
    const list = Array.isArray(regions) ? (regions as readonly RegionPatch[]) : [regions as RegionPatch];
    const tiles = list.slice(0, MAX_REGIONS).map((patch, index) => ({
        patch,
        index,
        set: patch.set ?? index,
        mid: patch.mid ?? new THREE.Vector2(0, 0),
        sides: patch.sides ?? new THREE.Vector4(patch.feather.x, patch.feather.x, patch.feather.y, patch.feather.y),
        shared: patch.shared ?? new THREE.Vector4(0, 0, 0, 0),
    }));
    // Sets in the order their first tile comes.
    const sets: RegionTile[][] = [];
    const seen = new Map<number, RegionTile[]>();
    for (const tile of tiles) {
        let set = seen.get(tile.set);
        if (!set) {
            set = [];
            seen.set(tile.set, set);
            sets.push(set);
        }
        set.push(tile);
    }
    return { tiles, sets };
}

/**
 * How much of each patch shows in a direction (a unit vector in the planet mesh's axes), before the camera's fade:
 * the same sums as the surface shader's, for tests and for anything that needs to know which patch is on top.
 *
 * Each patch fades out towards each side: over its border's fade on an outer side, and across the whole overlap on a
 * side another tile of its run overlaps. Within a run, the tiles' shares are each one's fade over all the tiles'
 * (so they always add up to one), and the run as a whole shows by as much as its tiles' outer fades say. Runs, and
 * patches that are not tiles, come in the order the planet lists them: an earlier one shows over a later one, which
 * gets only what the earlier leaves.
 *
 * `cover` is how much each set covers the direction, in the sets' order, before the earlier ones take their share.
 */
export function regionWeights(regions: RegionPatch | readonly RegionPatch[], direction: THREE.Vector3): { weights: number[]; cover: number[]; total: number } {
    const { tiles, sets } = regionTiles(regions);
    const d = direction.clone().normalize();
    const whole: number[] = [];
    const border: number[] = [];
    for (const tile of tiles) {
        const { patch } = tile;
        const towards = d.dot(patch.centre);
        const w = Math.max(1 + towards, 0.001);
        const at = [((2 * d.dot(patch.east)) / w - tile.mid.x) / patch.half.x, ((2 * d.dot(patch.north)) / w - tile.mid.y) / patch.half.y];
        const along = [-at[0], at[0], -at[1], at[1]];
        const width = tile.sides.toArray();
        const shared = tile.shared.toArray();
        const side = along.map((x, k) => 1 - smooth(1 - width[k], 1, x));
        const on = towards >= 0 ? 1 : 0;
        whole[tile.index] = on * side.reduce((a, b) => a * b, 1);
        border[tile.index] = on * side.map((s, k) => s + (1 - s) * shared[k]).reduce((a, b) => a * b, 1);
    }
    const weights = tiles.map(() => 0);
    const cover: number[] = [];
    let rest = 1;
    for (const set of sets) {
        if (set.length === 1) {
            const i = set[0].index;
            cover.push(border[i]);
            weights[i] = rest * border[i];
        } else {
            const all = Math.max(
                set.reduce((sum, tile) => sum + whole[tile.index], 0),
                1e-5
            );
            let covered = 0;
            for (const tile of set) {
                const share = (whole[tile.index] * border[tile.index]) / all;
                weights[tile.index] = rest * share;
                covered += share;
            }
            cover.push(covered);
        }
        rest *= 1 - cover[cover.length - 1];
    }
    return { weights, cover, total: weights.reduce((a, b) => a + b, 0) };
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
 * The file is used exactly as it arrives: it is 56 MB for a mesh 1024 squares across, and going over its three
 * million position numbers here once cost 90 ms of one frame. Each array is a view of the file's own bytes. Only
 * its heights and rises are looked through, once, for the highest of each (see RegionTop): a third as many numbers,
 * and a comparison each. A vertex's position is its unit direction, which is also its normal, so the two are the same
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
    const heights = new Float32Array(buffer, heightAt, vertices);
    const rise = new Float32Array(buffer, riseAt, vertices * 2);
    const top: RegionTop = { height: 0, rise: 0 };
    for (let v = 0; v < vertices; v++) {
        if (heights[v] > top.height) top.height = heights[v];
        if (rise[v * 2] > top.rise) top.rise = rise[v * 2];
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", directions);
    // The ball's normals: straight out. The patch's normal map carries the slopes, as it does on the ball.
    geometry.setAttribute("normal", directions);
    geometry.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(buffer, uvAt, vertices * 2), 2));
    geometry.setAttribute("regionHeight", new THREE.BufferAttribute(heights, 1));
    geometry.setAttribute("regionRise", new THREE.BufferAttribute(rise, 2));
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(buffer, indexAt, indices), 1));
    // Never culled or picked by its bounds; this only spares three from working them out.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    geometry.userData.top = top;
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
    const mid = grid.mid ?? { x: 0, y: 0 };
    if (!(half.x > 0) || !(half.y > 0) || !(pixelsWide > 0) || !(pixelsHigh > 0) || !Number.isFinite(grid.centre.latDeg) || !Number.isFinite(grid.centre.lonDeg)) return null;
    if (!Number.isFinite(mid.x) || !Number.isFinite(mid.y)) return null;
    // A tile's rise fades out only on its outer sides: across a side it shares, the next tile's ground carries on.
    const fades = grid.fadeSides ?? { west: true, east: true, south: true, north: true };
    const nearest = (a: number, aFades: boolean, b: number, bFades: boolean) => Math.min(aFades ? a : Infinity, bFades ? b : Infinity);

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
    const top: RegionTop = { height: 0, rise: 0 };

    for (let j = 0; j < sideDown; j++) {
        if (j > 0 && j % GRID_ROWS_A_TURN === 0) await pause();
        const y = mid.y + (1 - (2 * j) / quadsDown) * half.y;
        // The vertex's place in the patch's pixels: pixel centres are at whole numbers, the edge half a pixel out.
        const py = (j / quadsDown) * pixelsHigh - 0.5;
        const fadeDown = borderFade(nearest(py, fades.north, pixelsHigh - 1 - py, fades.south), feather);
        for (let i = 0; i < side; i++) {
            const v = j * side + i;
            const x = mid.x + ((2 * i) / quadsAcross - 1) * half.x;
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
            const inside = borderFade(nearest(px, fades.west, pixelsWide - 1 - px, fades.east), feather) * fadeDown;
            const above = Math.max(heights[v] - datum, 0);
            rise[v * 2] = inside * above;
            rise[v * 2 + 1] = above > 0 ? inside : 0;
            if (heights[v] > top.height) top.height = heights[v];
            if (rise[v * 2] > top.rise) top.rise = rise[v * 2];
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
    geometry.userData.top = top;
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

/** What region.json says of a patch's place, read before any of its pictures: enough to tell which patches are tiles of one run. */
export interface RegionHead {
    name: string;
    data: RegionFile;
    /** The projection's half extents: the whole run's, for a tile. */
    projectionHalf: { x: number; y: number };
    /** The patch's own rectangle on the projection's plane. */
    rect: { xMin: number; xMax: number; yMin: number; yMax: number };
    /** Tiles of one run share this; a patch that is not a tile has none. */
    run: string | null;
}

/** How a patch is drawn among the others: its set, and how many pixels deep each of its shared sides' overlap is. */
export interface RegionPlace {
    set: number;
    shared: RegionSideWidths;
}

const sideNamed = (side: unknown): RegionSide | null => (REGION_SIDES.includes(side as RegionSide) ? (side as RegionSide) : null);

/** A region.json's place on the planet, or null if it is not a stereographic patch with a centre. */
export function regionHead(name: string, data: RegionFile): RegionHead | null {
    const extents = data.projection?.planeHalfExtents ?? [data.projection?.planeHalfExtent ?? 0, data.projection?.planeHalfExtent ?? 0];
    const [halfX, halfY] = [Number(extents[0]), Number(extents[1])];
    if (data.projection?.type !== "stereographic" || !(halfX > 0) || !(halfY > 0) || !Number.isFinite(data.centre?.latDeg) || !Number.isFinite(data.centre?.lonDeg)) return null;
    const plane = data.tile?.planeRect;
    const isRect = !!plane && [plane.xMin, plane.xMax, plane.yMin, plane.yMax].every(Number.isFinite) && plane.xMax > plane.xMin && plane.yMax > plane.yMin;
    const rect = isRect ? { ...plane } : { xMin: -halfX, xMax: halfX, yMin: -halfY, yMax: halfY };
    // Tiles of one run share the run's projection, so the projection is what names the run.
    const run = isRect ? [data.centre.latDeg, data.centre.lonDeg, halfX, halfY, data.tile?.of ?? ""].join("/") : null;
    return { name, data, projectionHalf: { x: halfX, y: halfY }, rect, run };
}

/**
 * Which patches are tiles of one run and which of their sides they share, from their region.json alone.
 *
 * Tiles of one run have the same projection (centre and half extents) and a rectangle of its plane each. A side is
 * shared where the file lists an overlap there with another tile of the same run that the planet also lists. A
 * tile file that lists no overlaps has them worked out from the rectangles: two tiles of a run as wide as each other
 * (or as high) that overlap top to bottom (or side to side) share the sides that overlap, as deep as the overlap is.
 * Sets are numbered in the order of their first patch in the list; a patch that is not a tile is a set of its own.
 */
export function arrangeRegions(heads: readonly RegionHead[]): RegionPlace[] {
    const parent = heads.map((_, i) => i);
    const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
    const shared: RegionSideWidths[] = heads.map(() => ({}));
    const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
    heads.forEach((head, i) => {
        if (!head.run) return;
        const partners = heads.map((other, j) => ({ other, j })).filter(({ other, j }) => j !== i && other.run === head.run);
        const listed = head.data.tile?.overlaps;
        if (listed && listed.length > 0) {
            for (const overlap of listed) {
                const side = sideNamed(overlap.side);
                const partner = partners.find(({ other }) => other.name === overlap.withTile);
                const depth = Number(overlap.rows ?? overlap.columns);
                if (!side || !partner || !(depth > 0)) continue;
                shared[i][side] = depth;
                parent[root(i)] = root(partner.j);
            }
            return;
        }
        // No overlaps listed: from the rectangles, in this tile's pixels.
        const wide = Number(head.data.pixelsWide ?? head.data.pixels);
        const high = Number(head.data.pixelsHigh ?? head.data.pixels);
        const { rect } = head;
        for (const { other, j } of partners) {
            const o = other.rect;
            if (same(rect.xMin, o.xMin) && same(rect.xMax, o.xMax) && high > 0) {
                const perPixel = (rect.yMax - rect.yMin) / high;
                if (o.yMax > rect.yMax && o.yMin > rect.yMin && o.yMin < rect.yMax) shared[i].north = Math.round((rect.yMax - o.yMin) / perPixel);
                else if (o.yMin < rect.yMin && o.yMax < rect.yMax && o.yMax > rect.yMin) shared[i].south = Math.round((o.yMax - rect.yMin) / perPixel);
                else continue;
            } else if (same(rect.yMin, o.yMin) && same(rect.yMax, o.yMax) && wide > 0) {
                const perPixel = (rect.xMax - rect.xMin) / wide;
                if (o.xMax > rect.xMax && o.xMin > rect.xMin && o.xMin < rect.xMax) shared[i].east = Math.round((rect.xMax - o.xMin) / perPixel);
                else if (o.xMin < rect.xMin && o.xMax < rect.xMax && o.xMax > rect.xMin) shared[i].west = Math.round((o.xMax - rect.xMin) / perPixel);
                else continue;
            } else continue;
            parent[root(i)] = root(j);
        }
    });
    const numbers = new Map<number, number>();
    return heads.map((_, i) => {
        const r = root(i);
        if (!numbers.has(r)) numbers.set(r, numbers.size);
        return { set: numbers.get(r)!, shared: shared[i] };
    });
}

/** Read a region's region.json from `<folder>regions/<name>/`. Null, with a warning, if it is missing or not one this reads. */
async function readRegionHead(folder: string, name: string): Promise<RegionHead | null> {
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
    const head = regionHead(name, (await response.json()) as RegionFile);
    if (!head) console.warn(`The planet region at ${base} is not a stereographic patch with a centre, so it was not loaded.`);
    return head;
}

/** The fade widths, as shares of the way from the middle to each side, and which sides are shared, for a patch's shader. */
function sideWidths(head: RegionHead, place: RegionPlace, pixelsWide: number, pixelsHigh: number, blend: number): { sides: THREE.Vector4; shared: THREE.Vector4 } {
    const sides = REGION_SIDES.map((side) => {
        const across = side === "west" || side === "east" ? pixelsWide : pixelsHigh;
        const overlap = place.shared[side];
        if (overlap !== undefined) return Math.min(1, Math.max(0.001, (2 * overlap) / across));
        // An outer side: its own fade if the file gives one, else the patch's. A side the file leaves unfaded
        // because it was shared, with no tile there now, still fades, so the patch does not end in a hard edge.
        const own = Number(head.data.tile?.fadeSides?.[side] ?? head.data.edgeBlend?.sides?.[side]);
        return Math.min(0.9, Math.max(0.02, (2 * (own > 0 ? own : blend)) / across));
    });
    return { sides: new THREE.Vector4(...sides), shared: new THREE.Vector4(...REGION_SIDES.map((side) => (place.shared[side] !== undefined ? 1 : 0))) };
}

/** Load a region's pictures and mesh, as `place` puts it among the others. Null, with a warning, if it cannot be. */
async function loadRegionBody(folder: string, head: RegionHead, place: RegionPlace, anisotropy: number, radius: number, decoder: PlanetDecoder): Promise<RegionPatch | null> {
    const { name, data } = head;
    const base = `${folder}regions/${name}/`;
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
    const { rect } = head;
    const half = { x: (rect.xMax - rect.xMin) / 2, y: (rect.yMax - rect.yMin) / 2 };
    const mid = { x: (rect.xMax + rect.xMin) / 2, y: (rect.yMax + rect.yMin) / 2 };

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
                    // The rise fades only where the file's fade is: a tile's shared sides have none.
                    const fadeSides = data.tile?.fadeSides ?? data.edgeBlend?.sides;
                    const grid: RegionGrid = {
                        centre: data.centre,
                        half,
                        mid,
                        pixelsWide,
                        pixelsHigh,
                        featherPixels: blend,
                        fadeSides: fadeSides ? { west: !!(fadeSides.west ?? 0), east: !!(fadeSides.east ?? 0), south: !!(fadeSides.south ?? 0), north: !!(fadeSides.north ?? 0) } : undefined,
                    };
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
        half: new THREE.Vector2(half.x, half.y),
        mid: new THREE.Vector2(mid.x, mid.y),
        feather: new THREE.Vector2(share(pixelsWide), share(pixelsHigh)),
        ...sideWidths(head, place, pixelsWide, pixelsHigh, blend),
        set: place.set,
        greenNorth: !/south/i.test(data.normal?.green ?? ""),
        mesh,
        meshTop: regionMeshTop(mesh),
        radius,
        water: data.water?.channel === "alpha" && (data.water.file ?? fileName) === fileName,
        heightScale: Number.isFinite(data.mesh?.heightScale) ? Math.max(0, data.mesh?.heightScale ?? 1) : 1,
    };
}

/**
 * Load the regions a planet lists from `<folder>regions/<name>/`, at most MAX_REGIONS of them, in the order listed.
 * One that is missing or cannot be read is left out, with a warning, and the rest are drawn without it.
 *
 * Every region.json is read first, to tell which regions are tiles of one run (see arrangeRegions); then each
 * region's pictures and mesh are loaded, one region after another so that no more than one's pictures are being
 * decoded at once. If a tile could not be loaded, the others are arranged again without it, so none of them is left
 * waiting for a neighbour that is not there.
 */
export async function loadRegions(folder: string, names: readonly string[], anisotropy = 4, radius = 1, decoder: PlanetDecoder = mainThreadDecoder): Promise<RegionPatch[]> {
    const listed = names.slice(0, MAX_REGIONS);
    if (names.length > MAX_REGIONS) console.warn(`A planet lists ${names.length} regions; only the first ${MAX_REGIONS} are drawn.`);
    const heads: RegionHead[] = [];
    for (const name of listed) {
        try {
            const head = await readRegionHead(folder, name);
            if (head) heads.push(head);
        } catch (error) {
            console.warn(`The planet region "${name}" could not be read; the planet is shown without it.`, error);
        }
    }
    const places = arrangeRegions(heads);
    const loaded: { head: RegionHead; patch: RegionPatch }[] = [];
    for (let i = 0; i < heads.length; i++) {
        try {
            const patch = await loadRegionBody(folder, heads[i], places[i], anisotropy, radius, decoder);
            if (patch) loaded.push({ head: heads[i], patch });
        } catch (error) {
            console.warn(`The planet region "${heads[i].name}" could not be loaded; the planet is shown without it.`, error);
        }
    }
    if (loaded.length < heads.length) {
        const again = arrangeRegions(loaded.map(({ head }) => head));
        loaded.forEach(({ head, patch }, i) => {
            const pixelsWide = Number(head.data.pixelsWide ?? head.data.pixels) || (patch.texture.image as ImageBitmap).width;
            const pixelsHigh = Number(head.data.pixelsHigh ?? head.data.pixels) || (patch.texture.image as ImageBitmap).height;
            const blend = head.data.edgeBlend?.pixels ?? Math.min(pixelsWide, pixelsHigh) * 0.08;
            Object.assign(patch, { set: again[i].set }, sideWidths(head, again[i], pixelsWide, pixelsHigh, blend));
        });
    }
    return loaded.map(({ patch }) => patch);
}

/** Load one region from `<folder>regions/<name>/`, alone. Null, with a warning, if it is missing or not one this reads. */
export async function loadRegion(folder: string, name: string, anisotropy = 4, radius = 1, decoder: PlanetDecoder = mainThreadDecoder): Promise<RegionPatch | null> {
    return (await loadRegions(folder, [name], anisotropy, radius, decoder))[0] ?? null;
}

/** Whether patches of more than one set carry meshes, so each mesh must say which set it belongs to (see patchRegion). */
export function regionMeshesLayered(regions: readonly RegionPatch[]): boolean {
    return (
        new Set(
            regionTiles(regions)
                .tiles.filter((tile) => tile.patch.mesh)
                .map((tile) => tile.set)
        ).size > 1
    );
}

/**
 * What tells one surface shader with patches from another: which patches it has, with a colour map, a mesh or water
 * each, and how they are grouped. For the planet's material to give three, which must not hand one of these the
 * program built for another. One patch alone keeps the name it has always had.
 */
export function regionProgramKey(regions: RegionPatch | readonly RegionPatch[]): string {
    const { tiles } = regionTiles(regions);
    if (tiles.length === 1) {
        const region = tiles[0].patch;
        return `planet-region${region.colour ? "-colour" : ""}${region.mesh ? "-mesh" : ""}${region.water ? "-water" : ""}`;
    }
    const each = tiles.map(({ patch, set }) => `-${set}${patch.colour ? "c" : ""}${patch.mesh ? "m" : ""}${patch.water ? "w" : ""}`).join("");
    return `planet-regions${each}${regionMeshesLayered(tiles.map((tile) => tile.patch)) ? "-layered" : ""}`;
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

/** A name for the nth patch's uniform or variable: the first patch's is the name itself, as it was when there was one. */
const nth = (name: string, i: number): string => (i === 0 ? name : `${name}${i}`);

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

// With meshes from more than one set, each mesh says which set it is (the ball says nothing that is read).
const VERTEX_PARS_LAYER = `
attribute float regionLayer;
varying float vRegionLayer;`;

const VERTEX_LAYER = `
vRegionLayer = regionLayer;`;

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
uniform vec2 uRegionWaterDepth;
uniform vec3 uRegionWaterShallow;`;

// Shallow water is paler and greener than deep: its colour under the sun, so the night side stays dark.
const FRAGMENT_WATER_SHALLOWS = `
diffuseColor.rgb = mix(diffuseColor.rgb, uRegionWaterShallow, regionShallow * uRegionWaterDepth.x);
`;

// Inside the patches the ground is at least this matt, whatever the planet's roughness map says: see LAND. Outside
// them, so is whatever the ball's roughness map says is land, so the two agree across the border and whether or
// not the patches are shown; the ball's smooth water keeps its gloss.
const FRAGMENT_LAND_MATT = `
roughnessFactor = max(roughnessFactor, uRegionMatt * max(regionWeight, smoothstep(uRegionBallLand.x, uRegionBallLand.y, roughnessFactor)));
`;

// Water is smooth where land is rough.
const FRAGMENT_WATER_SMOOTH = `
roughnessFactor = mix(roughnessFactor, mix(uRegionWaterRough.x, uRegionWaterRough.y, regionRuffle), regionWater);
`;

// The planet's surface keeps only a little of the sun's shine, so that dry ground does not bleach. Water keeps it.
const FRAGMENT_WATER_SHINE = `
reflectedLight.directSpecular *= mix(1.0, uRegionWaterLight.x, regionWater);`;

// Water mirrors the sky, the more the more it is looked along: on the day side, a pale sheen towards the horizon
// in the colour of the planet's air. Even over all the water: nothing is laid on it that could read as a pattern.
const FRAGMENT_WATER_SKY = `
{
    float regionGlance = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 5.0);
    float regionDay = smoothstep(-0.05, 0.3, dot(normalize(vWorldNormal), normalize(sunPosition)));
    float regionDeep = mix(uRegionWaterDepth.y, 1.0, regionShallow);
    outgoingLight += regionWater * uRegionWaterLight.y * regionDeep * (0.02 + 0.98 * regionGlance) * regionDay * uSurfaceGlowColor * uSunScale;
}
`;

const sum = (terms: string[]): string => (terms.length > 0 ? terms.join(" + ") : "0.0");

/** The shader's text for a set of patches, built for the patches it is given. */
function regionShaderText(tiles: RegionTile[], sets: RegionTile[][]) {
    const anyMesh = tiles.some((tile) => tile.patch.mesh);
    const water = tiles.filter((tile) => tile.patch.water);
    const coloured = tiles.filter((tile) => tile.patch.colour);
    const layered = regionMeshesLayered(tiles.map((tile) => tile.patch));
    const w = (tile: RegionTile) => nth("regionW", tile.index);

    let pars = `
uniform float uRegionFade;
uniform float uRegionMatt;
uniform vec2 uRegionBallLand;
uniform mat3 normalMatrix;
varying vec3 vRegionDirection;`;
    for (const { index: i, patch } of tiles) {
        pars += `
uniform sampler2D ${nth("uRegionNormal", i)};${patch.colour ? `\nuniform sampler2D ${nth("uRegionColour", i)};` : ""}
uniform vec3 ${nth("uRegionCentre", i)};
uniform vec3 ${nth("uRegionEast", i)};
uniform vec3 ${nth("uRegionNorth", i)};
uniform vec2 ${nth("uRegionMid", i)};
uniform vec2 ${nth("uRegionHalf", i)};
uniform vec4 ${nth("uRegionSides", i)};
uniform vec4 ${nth("uRegionShared", i)};
uniform vec2 ${nth("uRegionScale", i)};${patch.water ? `\nuniform vec2 ${nth("uRegionShore", i)};` : ""}`;
    }
    if (anyMesh) pars += FRAGMENT_PARS_MESH;
    if (layered) pars += "\nvarying float vRegionLayer;";
    if (water.length > 0) pars += FRAGMENT_PARS_WATER;

    // Where this pixel is on each patch and how much of each shows there. Worked out once, where the planet's own
    // colour has just been read, and used again for the normal further down.
    let place = `
vec3 regionD = normalize(vRegionDirection);`;
    for (const tile of tiles) {
        const i = tile.index;
        const [towards, plane, at, side, outer] = ["regionTowards", "regionPlane", "regionAt", "regionSide", "regionOuter"].map((name) => nth(name, i));
        const multi = sets.find((set) => set.includes(tile))!.length > 1;
        place += `
float ${towards} = dot(regionD, ${nth("uRegionCentre", i)});
// The far side of the planet would divide by nothing; it is masked out below anyway.
vec2 ${plane} = 2.0 * vec2(dot(regionD, ${nth("uRegionEast", i)}), dot(regionD, ${nth("uRegionNorth", i)})) / max(1.0 + ${towards}, 0.001);
vec2 ${at} = (${plane} - ${nth("uRegionMid", i)}) / ${nth("uRegionHalf", i)};
// Each side's fade, west, east, south, north: the border's on an outer side, across the overlap on a shared one.
vec4 ${side} = 1.0 - smoothstep(1.0 - ${nth("uRegionSides", i)}, vec4(1.0), vec4(-${at}.x, ${at}.x, -${at}.y, ${at}.y));
vec4 ${outer} = mix(${side}, vec4(1.0), ${nth("uRegionShared", i)});
float ${nth("regionBorder", i)} = step(0.0, ${towards}) * ${outer}.x * ${outer}.y * ${outer}.z * ${outer}.w;${
            multi ? `\nfloat ${nth("regionWhole", i)} = step(0.0, ${towards}) * ${side}.x * ${side}.y * ${side}.z * ${side}.w;` : ""
        }
vec2 ${nth("regionUv", i)} = clamp(${at} * 0.5 + 0.5, 0.0, 1.0);`;
    }
    // Sets in order: each shows over what the earlier ones leave. Within a set of tiles, each tile's share is its
    // fade over all of theirs, so the shares add up to one wherever tiles overlap.
    place += `
float regionRest = 1.0;`;
    sets.forEach((set, k) => {
        const cover = nth("regionCover", k);
        if (set.length === 1) {
            const i = set[0].index;
            place += `
float ${cover} = ${nth("regionBorder", i)};
float ${w(set[0])} = regionRest * ${cover} * uRegionFade;`;
        } else {
            const all = nth("regionAll", k);
            place += `
float ${all} = max(${sum(set.map((tile) => nth("regionWhole", tile.index)))}, 0.00001);
float ${cover} = (${sum(set.map((tile) => `${nth("regionWhole", tile.index)} * ${nth("regionBorder", tile.index)}`))}) / ${all};`;
            for (const tile of set) place += `\nfloat ${w(tile)} = regionRest * ${nth("regionWhole", tile.index)} * ${nth("regionBorder", tile.index)} / ${all} * uRegionFade;`;
        }
        if (k < sets.length - 1) place += `\nregionRest *= 1.0 - ${cover};`;
    });
    place += `
float regionWeight = ${sum(tiles.map(w))};
`;

    // The ball is left out under the meshes, which are finer and can be lower than it, and a later set's mesh under
    // an earlier set's. Only inside the border's fade: across its outer half both are drawn, so no gap can open
    // between them, and there they are the same ground with the same maps on it. Tiles of one set are never left
    // out under each other: across their overlap both are drawn, and they are the same ground there.
    let leaveOut = "";
    if (anyMesh) {
        const meshSets = sets.map((set, k) => ({ set, k })).filter(({ set }) => set.some((tile) => tile.patch.mesh));
        const covers = meshSets.map(({ k }) => nth("regionCover", k));
        const ballCover = covers.reduce((a, b) => `max(${a}, ${b})`);
        const ball = `vRegionMesh < 0.5 && ${ballCover} > 0.5`;
        const under = meshSets
            .slice(0, -1)
            .map(({ k }) => `(vRegionLayer > ${k}.5 && ${nth("regionCover", k)} > 0.5)`)
            .join(" || ");
        leaveOut = layered ? `\nif (uRegionMeshShown > 0.5 && ((${ball}) || (vRegionMesh > 0.5 && (${under})))) discard;\n` : `\nif (uRegionMeshShown > 0.5 && ${ball}) discard;\n`;
    }

    // How much of this pixel is water, and how ruffled the weather has it here and now: 0 calm, 1 ruffled. One broad,
    // soft swell of noise over the first patch's plane (which runs on smoothly over all the others), far larger than
    // any lake and very slow. It is used for the sharpness of the sun's glint and for nothing else: see WATER. How
    // open the water is comes from the same picture read much more coarsely, twice: 1 well out from any shore,
    // falling towards one. Shallow is the other end of that, and only ever on water.
    let waterPlace = "";
    if (water.length > 0) {
        for (const { index: i } of water) waterPlace += `\nfloat ${nth("regionWaterHere", i)} = texture2D(${nth("uRegionNormal", i)}, ${nth("regionUv", i)}).a;`;
        const open = (i: number) =>
            `0.5 * (textureLod(${nth("uRegionNormal", i)}, ${nth("regionUv", i)}, ${nth("uRegionShore", i)}.x).a + textureLod(${nth("uRegionNormal", i)}, ${nth("regionUv", i)}, ${nth("uRegionShore", i)}.y).a)`;
        const opens = water.length === 1 ? open(water[0].index) : `(${sum(water.map((tile) => `${w(tile)} * ${open(tile.index)}`))}) / max(${sum(water.map(w))}, 0.00001)`;
        waterPlace += `
float regionWater = ${sum(water.map((tile) => `${nth("regionWaterHere", tile.index)} * ${w(tile)}`))};
float regionRuffle = 0.5 + 0.5 * snoise(vec3(regionPlane * uRegionWaterWind.x + vec2(1.0, 0.35) * time * uRegionWaterWind.y, time * uRegionWaterWind.z));
float regionOpen = ${opens};
float regionShallow = regionWater * (1.0 - smoothstep(0.5, 0.97, regionOpen));
`;
    }

    // The patches' colour in place of the planet's, before the planet's cloud shadows and fog are laid over it.
    let colour = "";
    if (coloured.length === 1) {
        const i = coloured[0].index;
        colour = `\nsampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, texture2D(${nth("uRegionColour", i)}, ${nth("regionUv", i)}).rgb, ${w(coloured[0])});\n`;
    } else if (coloured.length > 1) {
        const taken = sum(coloured.map(w));
        const put = sum(coloured.map((tile) => `${w(tile)} * texture2D(${nth("uRegionColour", tile.index)}, ${nth("regionUv", tile.index)}).rgb`));
        colour = `\nsampledDiffuseColor.rgb = sampledDiffuseColor.rgb * (1.0 - (${taken})) + ${put};\n`;
    }

    // After the planet's own normal map has been applied, and before anything is lit: each patch's normal, in its
    // own tangent frame, weighed in with the planet's.
    let normal = `
{
    vec3 regionNormalSum = vec3(0.0);`;
    for (const { index: i, patch } of tiles) {
        const plane = nth("regionPlane", i);
        normal += `
    {
        // Sampled everywhere, so the graphics card can choose its level of detail; used only where the weight is not zero.
        vec3 regionN = texture2D(${nth("uRegionNormal", i)}, ${nth("regionUv", i)}).xyz * 2.0 - 1.0;
        regionN.xy *= ${nth("uRegionScale", i)};${
            // Ground made taller is steeper by as much, and the patch's normal map was made for it at its own height.
            patch.mesh ? "\n        regionN.xy *= 1.0 + (uRegionHeightScale - 1.0) * vRegionRise;" : ""
        }${
            // And water is flat: whatever the sea bed does, the surface has no slope.
            patch.water ? `\n        regionN.xy *= 1.0 - ${nth("regionWaterHere", i)};` : ""
        }
        vec3 regionSum = ${nth("uRegionCentre", i)} + regionD;
        vec3 regionEastHere = ${nth("uRegionEast", i)} - 0.5 * ${plane}.x * regionSum;
        vec3 regionNorthHere = ${nth("uRegionNorth", i)} - 0.5 * ${plane}.y * regionSum;
        regionNormalSum += ${nth("regionW", i)} * normalize(normalMatrix * (regionN.x * regionEastHere + regionN.y * regionNorthHere + regionN.z * regionD)) * faceDirection;
    }`;
    }
    normal += `
    normal = normalize(normal * (1.0 - regionWeight) + regionNormalSum);
}
`;
    return { pars, place, leaveOut, waterPlace, colour, normal, anyMesh, layered, water: water.length > 0 };
}

/**
 * Add a planet's region patches to its surface shader: one patch, or several drawn at once (at most MAX_REGIONS),
 * blended as regionWeights says. Call after the surface's own patches. Returns the uniform that fades all the
 * patches in and out (set it each frame from regionFade) and, for patches with meshes, the one that says whether
 * the meshes are being drawn (1) or the ball is to be drawn whole (0), and the one for how many times as tall their
 * ground stands.
 *
 * Patches with a mesh need every geometry drawn with this shader to have `regionHeight` and `regionRise`
 * attributes: the region's mesh has its own, and the ball must be given NOT_REGION_MESH and nothing to gain. Where
 * meshes of more than one set are drawn (regionMeshesLayered), each geometry also needs `regionLayer`: a mesh its
 * patch's set, the ball anything.
 *
 * Each patch takes two texture units (its normal map, and its colour map if it has one) of the 16 most graphics
 * cards give a shader; the planet's surface takes seven of its own.
 */
export function patchRegion(
    shader: Shader,
    regions: RegionPatch | readonly RegionPatch[],
    strength = 1
): { fade: THREE.IUniform<number>; meshShown: THREE.IUniform<number>; heightScale: THREE.IUniform<number> } {
    const { tiles, sets } = regionTiles(regions);
    if (tiles.length === 0) throw new Error("Planet region shader: no regions to draw.");
    const meshed = tiles.find((tile) => tile.patch.mesh)?.patch;
    const fade = { value: 1 };
    const meshShown = { value: meshed ? 1 : 0 };
    const heightScale = { value: meshed?.heightScale ?? tiles[0].patch.heightScale ?? 1 };
    Object.assign(shader.uniforms, { uRegionFade: fade, uRegionMatt: { value: LAND.matt }, uRegionBallLand: { value: new THREE.Vector2(...LAND.ballLand) } });
    for (const { index: i, patch, mid, sides, shared } of tiles) {
        Object.assign(shader.uniforms, {
            [nth("uRegionNormal", i)]: { value: patch.texture },
            [nth("uRegionCentre", i)]: { value: patch.centre },
            [nth("uRegionEast", i)]: { value: patch.east },
            [nth("uRegionNorth", i)]: { value: patch.north },
            [nth("uRegionMid", i)]: { value: mid },
            [nth("uRegionHalf", i)]: { value: patch.half },
            [nth("uRegionSides", i)]: { value: sides },
            [nth("uRegionShared", i)]: { value: shared },
            [nth("uRegionScale", i)]: { value: new THREE.Vector2(strength, patch.greenNorth ? strength : -strength) },
        });
        if (patch.colour) shader.uniforms[nth("uRegionColour", i)] = { value: patch.colour };
        if (patch.water) shader.uniforms[nth("uRegionShore", i)] = { value: new THREE.Vector2(...shoreLevels(patch.texture)) };
    }
    const text = regionShaderText(tiles, sets);
    if (text.water) {
        Object.assign(shader.uniforms, {
            uRegionWaterRough: { value: new THREE.Vector2(WATER.calm, WATER.ruffled) },
            uRegionWaterLight: { value: new THREE.Vector2(WATER.shine, WATER.sheen) },
            uRegionWaterWind: { value: new THREE.Vector3(WATER.patches, WATER.travel, WATER.change) },
            uRegionWaterDepth: { value: new THREE.Vector2(WATER.shallowStrength, WATER.deepSheen) },
            uRegionWaterShallow: { value: new THREE.Vector3(...WATER.shallow) },
        });
    }
    if (text.anyMesh) Object.assign(shader.uniforms, { uRegionMeshShown: meshShown, uRegionHeightScale: heightScale, uRegionRadius: { value: meshed?.radius ?? 1 } });
    shader.vertexShader = swap(shader.vertexShader, "#include <common>", `#include <common>${VERTEX_PARS}${text.anyMesh ? VERTEX_PARS_MESH : ""}${text.layered ? VERTEX_PARS_LAYER : ""}`);
    shader.vertexShader = swap(shader.vertexShader, "#include <begin_vertex>", `#include <begin_vertex>${VERTEX_MAIN}`);
    if (text.anyMesh) shader.vertexShader = swap(shader.vertexShader, "#include <displacementmap_vertex>", `#include <displacementmap_vertex>${text.layered ? VERTEX_LAYER : ""}${VERTEX_RAISE_MESH}`);
    shader.fragmentShader = swap(shader.fragmentShader, "#include <common>", `#include <common>${text.pars}`);
    // The vendored renderer's own line, just after it has read the planet's colour map.
    const read = "diffuseColor *= sampledDiffuseColor;";
    shader.fragmentShader = swap(shader.fragmentShader, read, `${text.place}${text.leaveOut}${text.waterPlace}${text.colour}${read}${text.water ? FRAGMENT_WATER_SHALLOWS : ""}`);
    shader.fragmentShader = swap(shader.fragmentShader, "#include <clearcoat_normal_fragment_begin>", `${text.normal}#include <clearcoat_normal_fragment_begin>`);
    // After the surface has read its roughness: the patches' land made matt, then their water smooth.
    shader.fragmentShader = swap(shader.fragmentShader, "#include <metalnessmap_fragment>", `${FRAGMENT_LAND_MATT}${text.water ? FRAGMENT_WATER_SMOOTH : ""}#include <metalnessmap_fragment>`);
    if (text.water) {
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
