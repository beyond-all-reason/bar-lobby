// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The push-in onto the start shot, which a style may make several times slower than its other moves.

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SceneCameraSettings from "@renderer/scene3d/dev/SceneCameraSettings.vue";
import { planetDirector } from "@renderer/scene3d/director";
import { loadPlanetPack } from "@renderer/scene3d/pack";
import { START_SHOT, ignoredSettings, prepare, slowerFor, validate } from "@renderer/scene3d/rig";
import type { MoveContext, PoseRef, SceneData, Style } from "@renderer/scene3d/rig";
import { sceneData } from "./fixture";

type Planner = "curves" | "flyto";

const overview: PoseRef = { shot: "overview", body: "alpha", site: "a1" };
const landing: PoseRef = { shot: "landing", body: "alpha", site: "a1" };
const start: PoseRef = { shot: START_SHOT, body: "alpha", site: "a1" };
const startElsewhere: PoseRef = { shot: START_SHOT, body: "alpha", site: "a2" };
const startOnAnotherBody: PoseRef = { shot: START_SHOT, body: "beta", site: "b1" };

/** The fixture's data with the active style's push-in number set as given. The number sits beside its planner's pace. */
function dataWith(planner: Planner, value: unknown): SceneData {
    const data = structuredClone(sceneData(planner));
    const style = data.styles.styles.find((s) => s.id === data.styles.active)!;
    const holder = (planner === "curves" ? style.curve! : style) as unknown as Record<string, unknown>;
    holder.startSlower = value;
    return data;
}

const SHARES = Array.from({ length: 41 }, (_, i) => i / 40);
const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, i) => v - b[i]));
/** The camera at each share of a move. */
const sampled = (ctx: MoveContext) => SHARES.map((u) => ctx.path.at(u * ctx.duration));

describe.each<Planner>(["curves", "flyto"])("the push-in onto the start shot in the %s style", (planner) => {
    const ordinary = (from: PoseRef, to: PoseRef) => prepare(sceneData(planner), from, to);
    const slowed = (from: PoseRef, to: PoseRef, times = 3) => prepare(dataWith(planner, times), from, to);

    it.each([
        ["from the overview of the same site", overview, start],
        ["from the landing shot of the same site", landing, start],
        ["from another site of the same body", overview, startElsewhere],
    ])("takes the style's number of times as long %s", (_, from, to) => {
        const plain = ordinary(from, to);

        expect(slowed(from, to, 3).duration).toBeCloseTo(3 * plain.duration, 9);
        expect(slowed(from, to, 4.5).duration).toBeCloseTo(4.5 * plain.duration, 9);
    });

    it.each([
        ["left out", undefined],
        ["1", 1],
    ])("is exactly as it was with the number %s", (_, value) => {
        const [plain, same] = [ordinary(overview, start), prepare(dataWith(planner, value), overview, start)];

        expect(same.duration).toBe(plain.duration);
        expect(sampled(same)).toEqual(sampled(plain));
    });

    it.each([
        ["to another shot of the same site", overview, landing],
        ["away from the start shot", start, overview],
        ["to another site of the same body", overview, { shot: "overview", body: "alpha", site: "a2" }],
        ["to another body", landing, { shot: "overview", body: "beta", site: "b1" }],
    ])("leaves a move %s exactly as it was", (_, from, to) => {
        const [plain, same] = [ordinary(from, to), slowed(from, to)];

        expect(same.duration).toBe(plain.duration);
        expect(sampled(same)).toEqual(sampled(plain));
    });

    it("leaves a trip from another body that ends on the start shot exactly as it was", () => {
        const [plain, same] = [ordinary(landing, startOnAnotherBody), slowed(landing, startOnAnotherBody)];

        expect(same.navigation).toBe("travel");
        expect(slowerFor(same.style, landing, startOnAnotherBody)).toBe(1);
        expect(slowerFor(same.style, overview, start)).toBe(3);
        expect(same.duration).toBe(plain.duration);
        expect(sampled(same)).toEqual(sampled(plain));
    });

    it.each([
        ["from the overview of the same site", overview, start],
        ["from another site of the same body", overview, startElsewhere],
    ])("goes the same way and ends on the same pose %s", (_, from, to) => {
        const [plain, slow] = [ordinary(from, to), slowed(from, to, 3)];
        const [fast, slower] = [sampled(plain), sampled(slow)];

        // The same picture at the same share of the move: place, aim, lens and where the target sits on screen.
        SHARES.forEach((u, i) => {
            expect(apart(slower[i].pos, fast[i].pos), `place at ${u}`).toBeLessThan(1e-9);
            expect(apart(slower[i].target, fast[i].target), `aim at ${u}`).toBeLessThan(1e-9);
            expect(slower[i].fov, `lens at ${u}`).toBeCloseTo(fast[i].fov, 9);
            expect(apart(slower[i].hero, fast[i].hero), `hero at ${u}`).toBeLessThan(1e-9);
            expect(slower[i].u).toBeCloseTo(u, 9);
        });
        // On the shot at the end, at rest.
        const [end, plainEnd] = [slow.path.at(slow.duration), plain.path.at(plain.duration)];
        expect(apart(end.pos, slow.b.pos)).toBeLessThan(1e-9);
        expect(apart(end.target, slow.b.target)).toBeLessThan(1e-9);
        expect(apart(end.pos, plainEnd.pos)).toBeLessThan(1e-9);
        expect(slow.b).toEqual(plain.b);
        expect(end.t).toBeCloseTo(3 * plainEnd.t, 9);
    });

    it("is slower all the way through, with no pause", () => {
        const [plain, slow] = [ordinary(overview, start), slowed(overview, start, 3)];
        const [fast, slower] = [sampled(plain), sampled(slow)];
        const peak = Math.max(...fast.map((state) => state.speed));

        expect(peak).toBeGreaterThan(0);
        SHARES.forEach((u, i) => {
            // A third of the speed at every share of the move, so nowhere does it stop and wait.
            expect(Math.abs(3 * slower[i].speed - fast[i].speed), `speed at ${u}`).toBeLessThan(0.02 * peak);
            if (u > 0.05 && u < 0.85) expect(slower[i].speed, `moving at ${u}`).toBeGreaterThan(0);
        });
        expect(Math.max(...slower.map((state) => state.speed))).toBeLessThan(0.4 * peak);
    });

    it.each([
        ["0", 0],
        ["a negative number", -2],
        ["not a number", Number.NaN],
        ["no finite number", Number.POSITIVE_INFINITY],
        ["text", "3"],
        ["null", null],
    ])("ignores a number that is %s, and says so", (_, value) => {
        const data = dataWith(planner, value);
        const [plain, same] = [ordinary(overview, start), prepare(data, overview, start)];
        const name = planner === "curves" ? "curve.startSlower" : "startSlower";

        expect(same.duration).toBe(plain.duration);
        expect(sampled(same)).toEqual(sampled(plain));
        // The data is still usable; the setting is named as one that is ignored.
        expect(validate(data)).toEqual([]);
        expect(ignoredSettings(data)).toEqual([`styles: '${planner}' ${name} must be above 0`]);
    });

    it("names nothing as ignored when the number is left out or can be used", () => {
        expect(ignoredSettings(sceneData(planner))).toEqual([]);
        expect(ignoredSettings(dataWith(planner, 3))).toEqual([]);
        expect(validate(dataWith(planner, 3))).toEqual([]);
    });

    it("reads the number only from beside its own planner's pace", () => {
        const data = structuredClone(sceneData(planner));
        const style = data.styles.styles.find((s) => s.id === data.styles.active)!;
        // The other planner's place for it.
        if (planner === "curves") style.startSlower = 3;
        else style.curve = { ...sceneData("curves").styles.styles.find((s) => s.id === "curves")!.curve!, startSlower: 3 };

        expect(slowerFor(style, overview, start)).toBe(1);
        expect(prepare(data, overview, start).duration).toBe(ordinary(overview, start).duration);
    });

    it("never takes less than the style's shortest when the number is below 1", () => {
        const plain = ordinary(landing, start);
        const shortest = sceneData(planner).styles.styles.find((s) => s.id === planner)!.shortest;
        const quicker = slowed(landing, start, 0.25);

        expect(plain.duration).toBeGreaterThan(shortest);
        expect(quicker.duration).toBeCloseTo(Math.max(shortest, 0.25 * plain.duration), 9);
        expect(slowed(landing, start, 0.95).duration).toBeCloseTo(0.95 * plain.duration, 9);
    });
});

describe("the push-in as the director plays it", () => {
    const placements = { home: { body: "alpha", site: "a1" }, camp: { m1: { body: "alpha", site: "a2" }, m2: { body: "beta", site: "b1" } } };
    const report = () => planetDirector.report.value;
    const briefed = { shot: "overview", body: "camp", site: "m1" };
    const started = { shot: START_SHOT, body: "camp", site: "m1" };

    function load(data: SceneData) {
        planetDirector.useLoaded({ base: "bar://pack/planets/", data, placements, planets: [] });
    }

    /** Frames a move takes from one placement to another, and how far in the camera had come at each. */
    function framesFor(from: typeof briefed, to: typeof briefed): number[] {
        planetDirector.show(from, { cut: true });
        planetDirector.show(to);
        const approach: number[] = [];
        for (let i = 0; i < 8000 && report().phase !== "arrived"; i++) {
            planetDirector.frame(1 / 60);
            approach.push(report().approach);
        }
        return approach;
    }

    it("takes that many times as many frames, coming in steadily all the way", () => {
        load(sceneData());
        const plain = framesFor(briefed, started);
        load(dataWith("curves", 3));
        const slow = framesFor(briefed, started);

        expect(Math.abs(slow.length - 3 * plain.length)).toBeLessThanOrEqual(2);
        expect(report()).toEqual({ to: started, phase: "arrived", approach: 1, travelling: false });
        // What the start screen's blur follows rises all the way, and is as far in at the same share of the move.
        for (let i = 1; i < slow.length; i++) expect(slow[i]).toBeGreaterThanOrEqual(slow[i - 1] - 1e-9);
        for (const share of [0.25, 0.5, 0.75]) expect(slow[Math.round(share * slow.length)]).toBeCloseTo(plain[Math.round(share * plain.length)], 1);
    });

    it("plays every other move in as many frames as before", () => {
        const far = { shot: "overview", body: "camp", site: "m2" };
        load(sceneData());
        const [back, trip] = [framesFor(started, briefed).length, framesFor(briefed, far).length];
        load(dataWith("curves", 3));

        expect(framesFor(started, briefed)).toHaveLength(back);
        expect(framesFor(briefed, far)).toHaveLength(trip);
    });

    it("takes the number from the styles being tuned, for the next push-in and for one that is playing", () => {
        load(sceneData());
        const plain = framesFor(briefed, started).length;

        expect(planetDirector.setStyles(dataWith("curves", 4).styles)).toEqual([]);
        expect(Math.abs(framesFor(briefed, started).length - 4 * plain)).toBeLessThanOrEqual(2);

        // Tuned while it plays: the move is planned again from where the camera is, and still arrives.
        planetDirector.show(briefed, { cut: true });
        planetDirector.show(started);
        for (let i = 0; i < 10; i++) planetDirector.frame(1 / 60);
        const before = planetDirector.frame(0)!.camera.pos;
        expect(planetDirector.setStyles(dataWith("curves", 2).styles)).toEqual([]);
        planetDirector.restyle();
        expect(apart(planetDirector.frame(0)!.camera.pos, before)).toBeLessThan(1e-6);
        for (let i = 0; i < 8000 && report().phase !== "arrived"; i++) planetDirector.frame(1 / 60);
        expect(report()).toEqual({ to: started, phase: "arrived", approach: 1, travelling: false });
    });

    it("slows a push-in asked for while the camera is on its way round the same body, from where the camera is", () => {
        const flown = (data: SceneData) => {
            load(data);
            planetDirector.show({ shot: "overview", body: "home" }, { cut: true });
            planetDirector.show(briefed);
            for (let i = 0; i < 6; i++) planetDirector.frame(1 / 60);
            expect(report().phase).not.toBe("arrived");
            const before = planetDirector.frame(0)!.camera.pos;
            planetDirector.show(started);
            const jumped = apart(planetDirector.frame(0)!.camera.pos, before);
            let frames = 0;
            for (; frames < 8000 && report().phase !== "arrived"; frames++) planetDirector.frame(1 / 60);
            return { jumped, frames, end: planetDirector.frame(0)!.camera };
        };
        const [plain, slow] = [flown(sceneData()), flown(dataWith("curves", 3))];

        expect(slow.jumped).toBeLessThan(1e-6);
        expect(slow.frames).toBeGreaterThan(2 * plain.frames);
        expect(report()).toEqual({ to: started, phase: "arrived", approach: 1, travelling: false });
        expect(apart(slow.end.pos, plain.end.pos)).toBeLessThan(1e-9);
    });
});

describe.each<[Planner, string]>([
    ["curves", "Settle: times slower"],
    ["flyto", "Shortest s"],
])("the development camera panel's line for the push-in in the %s style", (planner, neighbour) => {
    const LABEL = "Mission start: times slower";
    let panel: ReturnType<typeof mount> | undefined;

    function open(data: SceneData) {
        planetDirector.useLoaded({ base: "bar://pack/planets/", data, placements: {}, planets: [] });
        panel = mount(SceneCameraSettings, { props: { modelValue: true } });
        const labels = panel.findAll(".dials label");
        const names = labels.map((label) => label.find("span").text());
        return { names, box: labels[names.indexOf(LABEL)]?.find("input") };
    }
    /** The number as the scene now has it, in the style it draws with. */
    const inScene = () => {
        const { style } = planetDirector.frame(0)!;
        return planner === "curves" ? style.curve!.startSlower : style.startSlower;
    };

    beforeEach(() => {
        vi.useFakeTimers();
        // The panel remembers whether its charts are open; the test window has nowhere to keep that.
        vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined });
    });
    afterEach(() => {
        panel?.unmount();
        panel = undefined;
        vi.unstubAllGlobals();
        vi.useRealTimers();
        planetDirector.forget();
    });

    it("is under Movement, after the pace controls, at 1 for a style that leaves the number out", () => {
        const { names, box } = open(sceneData(planner));

        expect(names).toContain(LABEL);
        expect(names.indexOf(LABEL)).toBe(names.indexOf(neighbour) + 1);
        expect((box!.element as HTMLInputElement).value).toBe("1");
        expect(inScene()).toBeUndefined();
    });

    it("shows the style's own number", () => {
        const { box } = open(dataWith(planner, 3.5));

        expect((box!.element as HTMLInputElement).value).toBe("3.5");
    });

    it("gives a change to the scene, which plays the push-in that much slower and plays it again to show it", async () => {
        const { box } = open(sceneData(planner));
        const plain = prepare(sceneData(planner), overview, start).duration;
        // The push-in is the last move played, so it is the one the change is shown on.
        planetDirector.show({ shot: "overview", body: "home" }, { cut: true });
        planetDirector.show({ shot: START_SHOT, body: "home" });
        planetDirector.skip();

        // Typed in and left, as the panel's boxes are read.
        (box!.element as HTMLInputElement).value = "4";
        await box!.trigger("change");
        await flushPromises();

        expect(inScene()).toBe(4);
        expect(planetDirector.busy.value).toBe(false);
        vi.advanceTimersByTime(400);
        expect(planetDirector.busy.value).toBe(true);
        expect(planetDirector.shownMove.value!.to.shot).toBe(START_SHOT);
        expect(planetDirector.shownMove.value!.duration).toBeCloseTo(4 * plain, 9);
    });

    it("puts the number in the style that 'Copy style' gives, beside its planner's pace", async () => {
        const copied = vi.fn(async (text: string) => void text);
        vi.stubGlobal("navigator", { clipboard: { writeText: copied } });
        const { box } = open(sceneData(planner));
        (box!.element as HTMLInputElement).value = "4";
        await box!.trigger("change");

        await panel!
            .findAll("button.chip")
            .find((button) => button.text() === "Copy style")!
            .trigger("click");
        await flushPromises();

        const style = JSON.parse(copied.mock.calls[0][0]) as Style;
        expect(style.id).toBe(planner);
        expect(planner === "curves" ? style.curve!.startSlower : style.startSlower).toBe(4);
        expect(planner === "curves" ? style.startSlower : style.curve).toBeUndefined();
    });
});

describe("loading a pack whose push-in number cannot be used", () => {
    const files = (data: SceneData): Record<string, unknown> => ({ "world.json": data.world, "shots.json": data.shots, "styles.json": data.styles });

    function serve(served: Record<string, unknown>) {
        vi.stubGlobal(
            "fetch",
            vi.fn(async (url: string) => {
                const name = url.split("/").at(-1)!;
                return name in served ? { ok: true, status: 200, json: async () => served[name] } : { ok: false, status: 404, json: async () => undefined };
            })
        );
    }

    let warn: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
        warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        warn.mockRestore();
    });

    it("loads it all the same, warns of the setting, and plays the push-in at the style's ordinary pace", async () => {
        serve(files(dataWith("curves", -1)));

        const pack = await loadPlanetPack("bar://pack/planets/");

        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toContain("curve.startSlower must be above 0");
        expect(warn.mock.calls[0][0]).toContain("ignored");
        expect(prepare(pack.data, overview, start).duration).toBe(prepare(sceneData(), overview, start).duration);
    });

    it("says nothing of a number it can use, or of none", async () => {
        serve(files(dataWith("curves", 3)));
        await loadPlanetPack("bar://pack/planets/");
        serve(files(sceneData()));
        await loadPlanetPack("bar://pack/planets/");

        expect(warn).not.toHaveBeenCalled();
    });
});
