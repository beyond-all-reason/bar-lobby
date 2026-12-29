// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// From the client's placements to the world's. The client speaks of a campaign id, "home" or "tutorial:<rootId>" as
// the body, and of a mission id as the site; the world speaks of its own bodies and sites. The pack's
// placements.json says which is which:
//
//   { "home": { "body": "<planet>", "site": "<site>" },
//     "<client body>": { "<mission id>": { "body": "<planet>", "site": "<site>" }, "*": { "body": "<planet>" } } }
//
// Whatever it does not cover still gets a place, so a new campaign or mission never leaves the scene stuck:
// missions are spread over the world's planets, in the order they are first asked for.

import type { PoseRef, World } from "@renderer/scene3d/rig";

/** A place in the world as placements.json writes it. */
export interface WorldPlace {
    body: string;
    site?: string;
}

export interface PlacementsFile {
    home?: WorldPlace;
    [clientBody: string]: WorldPlace | Record<string, WorldPlace> | undefined;
}

/** The client's placement: a shot of a client body, at a client site. */
export interface ClientPlacement {
    shot: string;
    body: string;
    site?: string;
}

export const HOME = "home";
/** The key in a body's entry that covers every mission it does not name. */
export const ANY = "*";

const isPlace = (value: unknown): value is WorldPlace => !!value && typeof value === "object" && typeof (value as WorldPlace).body === "string";

/** The world place, if it names a body (and site) that exists. */
function known(world: World, place: WorldPlace | undefined): WorldPlace | undefined {
    if (!isPlace(place)) return undefined;
    const body = world.bodies.find((b) => b.id === place.body);
    if (!body) return undefined;
    if (place.site !== undefined && !body.sites?.some((s) => s.id === place.site)) return { body: body.id };
    return place.site !== undefined ? { body: body.id, site: place.site } : { body: body.id };
}

/**
 * Makes a resolver for one world and one placements file. The resolver is deterministic for a given sequence of
 * calls: what it once gave for a placement it always gives again. Its only memory is which unmapped placements it
 * has spread, and in what order.
 */
export function placementResolver(world: World, file: PlacementsFile): (to: ClientPlacement) => PoseRef {
    // Where unmapped missions go: planets with sites, in the world's order; any planet if none has sites.
    const withSites = world.bodies.filter((b) => b.kind === "planet" && (b.sites?.length ?? 0) > 0);
    const planets = withSites.length > 0 ? withSites : world.bodies.filter((b) => b.kind === "planet");
    const spread = new Map<string, WorldPlace>();
    // How many unmapped missions have been given a site on each body, so the next goes to its next site.
    const used = new Map<string, number>();

    function nextSiteOn(bodyId: string): string | undefined {
        const sites = world.bodies.find((b) => b.id === bodyId)?.sites ?? [];
        if (sites.length === 0) return undefined;
        const n = used.get(bodyId) ?? 0;
        used.set(bodyId, n + 1);
        return sites[n % sites.length].id;
    }

    /** A place for something the file does not cover, remembered so it is the same next time. */
    function spreadOut(key: string, onBody: string | undefined, wantsSite: boolean): WorldPlace {
        const kept = spread.get(key);
        if (kept) return kept;
        const body = onBody ?? planets[spread.size % Math.max(1, planets.length)]?.id ?? world.home;
        const site = wantsSite ? nextSiteOn(body) : undefined;
        const place = site ? { body, site } : { body };
        spread.set(key, place);
        return place;
    }

    function worldPlace(to: ClientPlacement): WorldPlace {
        if (to.body === HOME) return known(world, isPlace(file.home) ? file.home : undefined) ?? { body: world.home };
        const entry = file[to.body];
        const named = entry && !isPlace(entry) ? entry : undefined;
        const any = known(world, named?.[ANY]);
        if (to.site) {
            const mapped = known(world, named?.[to.site]);
            if (mapped) return mapped;
            // A body entry with a catch-all keeps its missions on that planet; otherwise they are spread.
            return spreadOut(`${to.body}/${to.site}`, any?.body, true);
        }
        return any ?? spreadOut(to.body, undefined, false);
    }

    return (to) => {
        const place = worldPlace(to);
        // A body with sites is always looked at through one of them, as its shots are written for one.
        const site = place.site ?? world.bodies.find((b) => b.id === place.body)?.sites?.[0]?.id;
        return site ? { shot: to.shot, body: place.body, site } : { shot: to.shot, body: place.body };
    };
}
