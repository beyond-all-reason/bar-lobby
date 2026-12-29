// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Which planet a mission is on, for a part that draws without the planet scene, as the necklace's pearls do. The
// answer comes from the same two things the scene works from: the table of places in the pack's planets folder
// (placements.json), with the places the pack's mission files name laid over it (see mergeMissionPlaces in
// @shared/mission-presentation). The table is fetched as a plain file, once for a pack; until it has come, and in a
// pack without one, only the mission files count. Only in branded mode, like everything else the pack gives.
//
// The table comes from disk and nobody has checked it, so nothing is taken from it but a planet's id, and only one
// that is a plain id: it goes into the name of a token and of a file.

import { computed, shallowRef, watch } from "vue";
import { brandingLogic } from "@renderer/logic/branding";
import { mergeMissionPlaces } from "@shared/mission-presentation";

const TABLE_FILE = "placements.json";
/** Larger than any real table: one that is bigger is not parsed at all. */
export const PLACES_TABLE_MAX_LENGTH = 256 * 1024;
/** The key in a track's entry that covers every mission it does not name. */
const ANY = "*";
const PLANET_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

type Table = Record<string, unknown>;

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

/** The text of a table of places as the table, or an empty one when it cannot be used. */
export function parsePlacesTable(text: string): Table {
    if (text.length > PLACES_TABLE_MAX_LENGTH) return {};
    try {
        const parsed: unknown = JSON.parse(text);
        return isRecord(parsed) ? parsed : {};
    } catch {
        return {};
    }
}

function planetIn(entry: unknown): string | undefined {
    const body = isRecord(entry) ? entry.body : undefined;
    return typeof body === "string" && PLANET_ID.test(body) ? body : undefined;
}

/**
 * The planet a table has for a mission of a track (a campaign's id, or "tutorial:<root id>"): the mission's own, or
 * else the one for any mission of the track. None when the table says nothing usable of it.
 */
export function planetOfMission(table: Table, trackId: string, missionId: string): string | undefined {
    const track = Object.hasOwn(table, trackId) ? table[trackId] : undefined;
    // An entry that is itself a place, as the table's "home" is, is not a track's.
    if (!isRecord(track) || typeof track.body === "string") return undefined;
    const own = missionId !== ANY && Object.hasOwn(track, missionId) ? planetIn(track[missionId]) : undefined;
    return own ?? (Object.hasOwn(track, ANY) ? planetIn(track[ANY]) : undefined);
}

// The pack's own table, once it has been fetched. A table that is not there or cannot be used is an empty one.
const fetched = shallowRef<Table>({});

async function readTable(base: string): Promise<Table> {
    try {
        const response = await fetch(base + TABLE_FILE, { cache: "no-store" });
        return response.ok ? parsePlacesTable(await response.text()) : {};
    } catch {
        return {};
    }
}

watch(
    () => brandingLogic.planetsBase(),
    async (base) => {
        fetched.value = {};
        if (!base) return;
        const table = await readTable(base);
        // The pack may have been switched off, or be another, by the time its table has come.
        if (brandingLogic.planetsBase() === base) fetched.value = table;
    },
    { immediate: true }
);

const places = computed(() => mergeMissionPlaces(fetched.value, brandingLogic.missions()));

export const missionPlanetLogic = {
    /** The id of the planet a mission of a track is on, as far as the pack says. */
    of: (trackId: string | undefined, missionId: string) => (trackId === undefined ? undefined : planetOfMission(places.value, trackId, missionId)),
};
