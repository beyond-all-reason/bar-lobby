// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Reads the planet scene's data from the branding pack's planets folder: the world, its shots, the camera styles,
// how the client's placements map onto the world, which bodies have full planet art, and the look of the sky.

import { withMissionPlaces } from "@renderer/scene3d/mission-places";
import { plainPath } from "@renderer/scene3d/paths";
import { ignoredSettings, validate } from "@renderer/scene3d/rig";
import type { SceneData } from "@renderer/scene3d/rig";
import type { PlacementsFile } from "@renderer/scene3d/placements";
import { skyFrom } from "@renderer/scene3d/sky";
import type { SkyStars } from "@renderer/scene3d/sky";

export interface PlanetPack {
    base: string;
    data: SceneData;
    placements: PlacementsFile;
    /** Bodies with a folder of planet art. */
    planets: string[];
    /** The look of the stars, from sky.json. Left out, the code's own. */
    sky?: SkyStars;
}

/** A pack file's URL: the base with a plain relative path appended. */
export function packUrl(base: string, relative: string): string {
    if (!plainPath(relative)) throw new Error(`"${relative}" is not a plain path inside the planets folder`);
    return base + relative;
}

async function readJson<T>(base: string, relative: string, optional: true): Promise<T | undefined>;
async function readJson<T>(base: string, relative: string): Promise<T>;
async function readJson<T>(base: string, relative: string, optional = false): Promise<T | undefined> {
    // Never from the cache: in development these files are read again when they change on disk.
    const response = await fetch(packUrl(base, relative), { cache: "no-store" });
    if (!response.ok) {
        if (optional) return undefined;
        throw new Error(`The planets folder has no usable ${relative} (${response.status})`);
    }
    try {
        return (await response.json()) as T;
    } catch (error) {
        if (optional) return undefined;
        throw new Error(`${relative} in the planets folder is not JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
}

/** Load and check the pack's planet data. Throws, with every problem found, when it cannot be used; warns of a setting it ignores. */
export async function loadPlanetPack(base: string): Promise<PlanetPack> {
    const [world, shots, styles, placements, index, skyFile] = await Promise.all([
        readJson<SceneData["world"]>(base, "world.json"),
        readJson<SceneData["shots"]>(base, "shots.json"),
        readJson<SceneData["styles"]>(base, "styles.json"),
        readJson<PlacementsFile>(base, "placements.json", true),
        readJson<unknown>(base, "index.json", true),
        readJson<unknown>(base, "sky.json", true),
    ]);
    const data = { world, shots, styles };
    const problems = validate(data);
    if (problems.length > 0) throw new Error(`The planets folder's data cannot be used: ${problems.join("; ")}`);
    // A setting that is wrong but can be done without does not stop the scene: it is left out, and said.
    for (const setting of ignoredSettings(data)) console.warn(`A setting in the planets folder's data cannot be used, so it is ignored: ${setting}.`);
    // The sky is the same: whatever of sky.json cannot be used is left as the code has it, and said in one go.
    const sky = skyFrom(skyFile);
    if (sky.ignored.length > 0) console.warn(`Some of sky.json in the planets folder cannot be used, so it is ignored: ${sky.ignored.join("; ")}.`);
    const planets = Array.isArray(index) ? index.filter((id): id is string => typeof id === "string" && plainPath(id)) : [];
    // The places the pack's mission files name are laid over the table: see @renderer/scene3d/mission-places.
    return { base, data, placements: withMissionPlaces(placements && typeof placements === "object" ? placements : {}), planets, sky: sky.stars };
}
