// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A small made-up world for the planet scene's tests. The real world only ever comes from the branding pack.

import type { SceneData, Style } from "@renderer/scene3d/rig";

export const flyto: Style = {
    id: "flyto",
    label: "Fly to",
    pace: 1,
    shortest: 1,
    arc: 1.4,
    swing: 60,
    swingEase: 0.5,
    swingFar: 120,
    swingWithin: 10,
    faceTravel: 1,
    backwards: true,
    lift: 0.2,
    ftl: { fadeIn: 0.5, fadeOut: 0.5 },
    linger: { seconds: 1, beyond: 1000 },
    landing: { slower: 2, from: 0.6 },
    momentum: 0.5,
    clearance: 0.5,
    streaks: { opacity: 0.3, count: 100, length: 10 },
    wisps: { opacity: 0.5, color: "#ffffff", sparks: 0.5, sparkColor: "#ffffff", edge: 0.3, thickness: 1 },
    distortion: { stretch: 0, smear: 0, split: 0, shimmer: 0, ripple: 0, tint: 0, flash: 0, glitch: 0 },
    mosaic: { opacity: 0, cells: 100, speed: 60, fill: 0.5, even: 1, outline: 0, moments: 0, chains: 0 },
    vignette: { edges: 0, centre: 0 },
    lensKick: { from: 10, full: 100, degrees: 5 },
    shake: { from: 1, full: 5, degrees: 0.5, frequency: 3 },
    lean: 0,
};

export const curves: Style = {
    ...flyto,
    id: "curves",
    label: "Curves",
    planner: "curves",
    curve: { pace: 2, turnLimit: 50, easing: [0.2, 0, 0.3, 1], turn: [0.3, 0, 0.7, 1], turnBoost: 2, lockOn: 0.4, bank: 5, bankNear: 1, boost: 6, hold: 1, settle: 1, dropAt: 4 },
};

export function sceneData(active = "curves"): SceneData {
    return {
        world: {
            spread: 1,
            home: "alpha",
            groups: [{ id: "g", name: "G", color: "#888888" }],
            bodies: [
                {
                    id: "alpha",
                    name: "Alpha",
                    kind: "planet",
                    group: "g",
                    position: [0, 0, 0],
                    radius: 1,
                    sites: [
                        { id: "a1", name: "A1", lat: 0, lon: 0 },
                        { id: "a2", name: "A2", lat: 20, lon: 70 },
                    ],
                },
                {
                    id: "beta",
                    name: "Beta",
                    kind: "planet",
                    group: "g",
                    position: [5000, 0, 0],
                    radius: 1,
                    sites: [
                        { id: "b1", name: "B1", lat: -10, lon: 30 },
                        { id: "b2", name: "B2", lat: 30, lon: -40 },
                    ],
                },
                { id: "gamma", name: "Gamma", kind: "planet", group: "g", position: [0, 0, 6000], radius: 1 },
                { id: "haze", name: "Haze", kind: "nebula", group: "g", position: [100, 100, 100], radius: 5 },
            ],
        },
        shots: {
            shots: {
                landing: { position: [0, 0.2, 1.4], target: [0, 0, 1] },
                overview: { position: [0, 0, 3], target: [0, 0, 0] },
                drop: { position: [0, 0, 1.3], target: [0, 0, 1] },
            },
        },
        styles: { active, styles: [flyto, curves] },
    };
}
