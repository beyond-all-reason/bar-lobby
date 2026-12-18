// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// How tall the ground of a planet's region mesh stands, for tuning by eye while the client runs.
//
// The value a planet starts from comes with its art: "regionHeightScale" in its planet.json if it has one, else
// what the region's own region.json asks for, else 1 (the planet's own scale). The scene camera panel can put
// another in its place while the client runs; nothing is written to the pack.

import { reactive } from "vue";

export const regionTuning = reactive<{
    /** Set from the panel: used in place of the pack's for every region mesh on show. Null for the pack's own. */
    heightScale: number | null;
    /** The pack's value for the region mesh most lately built, for the panel to show and go back to. Null if none. */
    fromPack: number | null;
    /** Set from the panel: whether planets draw their clouds and the shadows those cast, to see the ground bare. */
    clouds: boolean;
    /** Set from the panel: whether clouds are broken up with fine detail close up (see cloudDetail.ts), to compare. */
    cloudDetail: boolean;
    /** Set from the panel: how tall a cloud layer with depth is, as a share of the radius of its base. Null for the usual. */
    cloudHeight: number | null;
}>({ heightScale: null, fromPack: null, clouds: true, cloudDetail: true, cloudHeight: null });
