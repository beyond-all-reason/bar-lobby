// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A planet's look, for tuning by eye while the client runs: how tall its ground stands, its air, and its clouds.
//
// What a planet starts from comes with its art, in its planet.json (see stage/planet/look.ts). Each planet that is
// built says here what its file gave. The scene camera panel can put another look in its place, planet by planet,
// and each planet takes it up on its next frame; the panel gives the look on show as the text to paste into the
// planet's file. Nothing is written to the pack.

import { reactive } from "vue";
import { PARALLAX_STRENGTH } from "@renderer/scene3d/parallax";
import type { PlanetLook } from "@renderer/scene3d/stage/planet/look";

/** A planet that has been built, as the panel needs to know it. */
export interface TunedPlanet {
    name: string;
    /** The look its file gave: what the panel starts from and goes back to. */
    fromPack: PlanetLook;
    /** Whether it has a region mesh, whose ground can be made taller by itself. */
    regionMesh: boolean;
    /** Whether it has air. */
    air: boolean;
}

export const planetTuning = reactive<{
    /** The planets built so far, by body id. One built again says again what its file gave. */
    planets: Record<string, TunedPlanet>;
    /** Set from the panel, by body id: the look used in place of the file's. None for the file's own. */
    set: Record<string, PlanetLook>;
    /** Set from the panel: whether planets draw their clouds and the shadows those cast, to see the ground bare. */
    clouds: boolean;
    /** Set from the panel: whether clouds are broken up with fine detail close up (see cloudDetail.ts), to compare. */
    cloudDetail: boolean;
    /** Set from the panel: how tall a cloud layer with depth is, as a share of the radius of its base. Null for the usual. */
    cloudHeight: number | null;
    /** Set from the panel: how far the camera moves with the pointer at rest, as a share of the planet's radius. 0 is not at all. */
    parallax: number;
}>({ planets: {}, set: {}, clouds: true, cloudDetail: true, cloudHeight: null, parallax: PARALLAX_STRENGTH });
