// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Which site the director has marked, frame by frame. Each place has its own mark, and no mark is drawn while the
// camera is on its way from one place to another: the mark of the place left goes as the move starts, and the mark
// of the place gone to comes as the camera arrives. A move within one planet and a trip to another are the same in
// this. And what the director passes on of where the canvas drew the mark, for the interface to stand things by.

import { beforeEach, describe, expect, it } from "vitest";
import { MARK_LEAD, planetDirector } from "@renderer/scene3d/director";
import { sceneData } from "./fixture";

const placements = { home: { body: "alpha", site: "a1" }, camp: { m1: { body: "alpha", site: "a2" }, m2: { body: "beta", site: "b1" }, m3: { body: "beta", site: "b2" } } };
const landing = { shot: "landing", body: "home" };
const near = { shot: "overview", body: "camp", site: "m1" };
const far = { shot: "overview", body: "camp", site: "m2" };
const farOther = { shot: "overview", body: "camp", site: "m3" };
const STEP = 1 / 60;

function load(active = "curves") {
    planetDirector.useLoaded({ base: "bar://pack/planets/", data: sceneData(active), placements, planets: [] });
}

/** Play the move on show to its end, and give what was marked in each frame with how long the move then had left. */
function play(): { site: string | null; left: number; travelling: boolean }[] {
    const frames: { site: string | null; left: number; travelling: boolean }[] = [];
    for (let i = 0; i < 20000 && planetDirector.report.value.phase !== "arrived"; i++) {
        const frame = planetDirector.frame(STEP)!;
        const move = planetDirector.shownMove.value!;
        // The frame just played may have been the move's last.
        const moving = (planetDirector.report.value.phase as string) !== "arrived";
        frames.push({ site: frame.site, left: moving ? (1 - planetDirector.progress.value) * move.duration : 0, travelling: planetDirector.report.value.travelling });
    }
    return frames;
}

describe.each(["curves", "flyto"])("the site the director has marked, in the %s style", (style) => {
    beforeEach(() => load(style));

    it("marks the site at once on a cut, and none for a placement that names no site", () => {
        planetDirector.show(landing, { cut: true });
        expect(planetDirector.frame(0)!.site).toBeNull();
        planetDirector.show(far, { cut: true });
        expect(planetDirector.frame(0)!.site).toBe("beta/b1");
    });

    it("marks nothing while the camera moves to another place on the same planet, and the new place as it arrives", () => {
        planetDirector.show(far, { cut: true });
        expect(planetDirector.frame(0)!.site).toBe("beta/b1");

        planetDirector.show(farOther);
        expect(planetDirector.shownMove.value!.navigation).toBe("site");
        const frames = play();

        // The mark of the place left is gone from the first frame, and never comes back.
        expect(frames[0].site).toBeNull();
        expect(frames.some((frame) => frame.site === "beta/b1")).toBe(false);
        // The mark of the place gone to is drawn for the last stretch of the move only, and from then on.
        const first = frames.findIndex((frame) => frame.site === "beta/b2");
        expect(first).toBeGreaterThan(0);
        expect(frames.slice(0, first).every((frame) => frame.site === null)).toBe(true);
        expect(frames.slice(first).every((frame) => frame.site === "beta/b2")).toBe(true);
        expect(frames[first].left).toBeLessThanOrEqual(MARK_LEAD);
        expect(frames[first - 1].left).toBeGreaterThan(MARK_LEAD);
        expect(planetDirector.frame(0)!.site).toBe("beta/b2");
    });

    it("marks nothing on a trip to another planet either, through faster-than-light and after, until the camera is arriving", () => {
        planetDirector.show(near, { cut: true });
        expect(planetDirector.frame(0)!.site).toBe("alpha/a2");

        planetDirector.show(far);
        expect(planetDirector.shownMove.value!.navigation).toBe("travel");
        const frames = play();

        expect(frames.some((frame) => frame.travelling)).toBe(true);
        expect(frames.some((frame) => frame.site === "alpha/a2")).toBe(false);
        expect(frames.filter((frame) => frame.travelling).every((frame) => frame.site === null)).toBe(true);
        const first = frames.findIndex((frame) => frame.site === "beta/b1");
        expect(first).toBeGreaterThan(0);
        expect(frames.slice(0, first).every((frame) => frame.site === null)).toBe(true);
        expect(frames.slice(first).every((frame) => frame.site === "beta/b1")).toBe(true);
        expect(frames[first].left).toBeLessThanOrEqual(MARK_LEAD);
        expect(frames[first - 1].left).toBeGreaterThan(MARK_LEAD);
    });
});

describe("where the director says the mark is on screen", () => {
    const seen = { x: 0.25, y: 0.5, radius: 0.125 };
    beforeEach(() => load());

    it("stops saying where the mark of a place is the moment another place is asked for, before any frame is drawn", () => {
        planetDirector.show(far, { cut: true });
        planetDirector.frame(0);
        planetDirector.sawMark(seen);

        planetDirector.show(farOther);
        expect(planetDirector.mark.value).toBeNull();
    });
});
