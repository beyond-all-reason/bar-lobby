// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// How a planet's decoded pictures are handed to the graphics card and let go of: every strip sent once, in order,
// and closed; nothing left holding memory whether the hand-over finishes or the planet is let go of part of the way.

import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { disposeMaps, uploadMaps } from "@renderer/scene3d/stage/planet/planet";
import type { MapCard, PlanetMaps } from "@renderer/scene3d/stage/planet/planet";

/** A stand-in for a decoded strip: it only knows whether it has been closed. */
function strip(y: number) {
    const bitmap = { closed: false, close: () => (bitmap.closed = true) };
    return { bitmap: bitmap as unknown as ImageBitmap, y, seen: bitmap };
}

function emptyMaps(): PlanetMaps {
    return { diffuse: null, displacement: null, normal: null, roughness: null, emissive: null, clouds: null, cloudsNormal: null, cloudsDetail: null, heights: null };
}

function inStrips(count: number) {
    const texture = new THREE.DataTexture(null, 8, 8);
    const strips = Array.from({ length: count }, (_, i) => strip(i * 2));
    texture.userData.strips = [...strips];
    return { texture, strips };
}

function recorder() {
    const calls: string[] = [];
    const card: MapCard = {
        whole: () => calls.push("whole"),
        room: () => calls.push("room"),
        strip: (_texture, _bitmap, y, last) => calls.push(`strip ${y}${last ? " last" : ""}`),
    };
    return { calls, card };
}

/** The clock uploadMaps reads, standing still until a stand-in strip moves it on by what that strip takes. */
let now = 0;
const takes = (ms: number) => () => void (now += ms);

describe("planet maps going to the graphics card", () => {
    beforeEach(() => {
        now = 0;
        vi.spyOn(performance, "now").mockImplementation(() => now);
    });
    afterEach(() => vi.restoreAllMocks());

    it("sends a picture's strips in order after making room, marks the last, and closes each", async () => {
        const maps = emptyMaps();
        const { texture, strips } = inStrips(3);
        maps.diffuse = texture;
        const { calls, card } = recorder();
        let waits = 0;
        await uploadMaps(maps, card, async () => void waits++);
        expect(calls).toEqual(["room", "strip 0", "strip 2", "strip 4 last"]);
        expect(strips.every((s) => s.seen.closed)).toBe(true);
        expect(texture.userData.strips).toBeUndefined();
        // Three tiny strips fit in one frame's allowance: there is nothing to wait for.
        expect(waits).toBe(0);
    });

    it("waits for the next frame once a frame's allowance of time is used", async () => {
        const maps = emptyMaps();
        maps.diffuse = inStrips(4).texture;
        const calls: string[] = [];
        // Each strip takes well over the allowance.
        const slow = takes(8);
        const card: MapCard = { whole: () => undefined, room: () => undefined, strip: (_t, _b, y) => (slow(), calls.push(`strip ${y}`)) };
        let waits = 0;
        await uploadMaps(maps, card, async () => void waits++);
        expect(calls).toHaveLength(4);
        expect(waits).toBe(4);
    });

    it("does not start a strip that would take the frame past its allowance", async () => {
        const maps = emptyMaps();
        maps.diffuse = inStrips(4).texture;
        const calls: string[] = [];
        // Each strip takes most of the allowance: a second in the same frame would run to nearly twice it.
        const busy = takes(6);
        const card: MapCard = { whole: () => undefined, room: () => undefined, strip: (_t, _b, y) => (busy(), calls.push(`strip ${y}`)) };
        let waits = 0;
        await uploadMaps(
            maps,
            card,
            async () => void waits++,
            () => 8
        );
        expect(calls).toHaveLength(4);
        // One strip a frame: a wait before each but the first, and none after the last, which left room.
        expect(waits).toBe(3);
    });

    it("stops sending a picture that is let go of while it waits for a frame", async () => {
        const maps = emptyMaps();
        const { texture, strips } = inStrips(4);
        maps.diffuse = texture;
        const calls: string[] = [];
        const busy = takes(6);
        const card: MapCard = { whole: () => undefined, room: () => undefined, strip: (_t, _b, y) => (busy(), calls.push(`strip ${y}`)) };
        await uploadMaps(
            maps,
            card,
            async () => disposeMaps(maps),
            () => 8
        );
        expect(calls).toEqual(["strip 0"]);
        expect(strips.every((s) => s.seen.closed)).toBe(true);
    });
});
