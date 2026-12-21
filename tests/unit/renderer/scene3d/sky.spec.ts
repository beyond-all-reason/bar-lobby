// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The check of what a pack's sky.json gives. What the numbers look like drawn can only be seen on screen.

import { afterEach, describe, expect, it, vi } from "vitest";
import { loadPlanetPack } from "@renderer/scene3d/pack";
import { SKY_DEFAULTS, skyFrom } from "@renderer/scene3d/sky";
import { sceneData } from "./fixture";

describe("what a pack's sky.json gives", () => {
    it("takes the numbers it is given and leaves the rest as the code has them", () => {
        const { stars, ignored } = skyFrom({ stars: { bright: 600, dust: 0.25, knots: 0 } });
        expect(ignored).toEqual([]);
        expect(stars).toEqual({ ...SKY_DEFAULTS, bright: 600, dust: 0.25, knots: 0 });
    });

    it("ignores what it cannot use, says each, and keeps the rest", () => {
        const { stars, ignored } = skyFrom({
            stars: { bright: "many", thinning: 9, dust: -0.1, knots: 2.5, seed: Number.NaN, glow: null, sparkle: 1, brightest: 80 },
            clouds: {},
        });
        expect(stars).toEqual({ ...SKY_DEFAULTS, brightest: 80 });
        expect(ignored).toEqual([
            "'clouds' is not a part of the sky",
            "stars.bright must be a number",
            "stars.thinning must be between 0.6 and 1.6",
            "stars.dust must be between 0 and 1",
            "stars.knots must be a whole number",
            "stars.seed must be a number",
            "stars.glow must be a number",
            "stars.sparkle is not a setting",
        ]);
    });

    it("takes only its own settings, not names every object carries", () => {
        const read = skyFrom(JSON.parse('{ "stars": { "constructor": 3, "toString": 1, "hasOwnProperty": 2 } }'));
        expect(read.stars).toEqual(SKY_DEFAULTS);
        expect(Object.keys(read.stars).sort()).toEqual(Object.keys(SKY_DEFAULTS).sort());
        expect(read.ignored).toEqual(["stars.constructor is not a setting", "stars.toString is not a setting", "stars.hasOwnProperty is not a setting"]);
    });

    it("ignores a file or a block that is not an object", () => {
        expect(skyFrom([1, 2]).stars).toEqual(SKY_DEFAULTS);
        expect(skyFrom([1, 2]).ignored).toHaveLength(1);
        expect(skyFrom("stars").ignored).toHaveLength(1);
        expect(skyFrom({ stars: [0.5] })).toEqual({ stars: SKY_DEFAULTS, ignored: ["'stars' must be an object"] });
    });
});

describe("the pack reader and the sky", () => {
    afterEach(() => vi.unstubAllGlobals());

    /** A planets folder holding the made-up world and, if given, this text as its sky.json. */
    function serve(sky?: string) {
        const data = sceneData();
        const files: Record<string, string> = { "world.json": JSON.stringify(data.world), "shots.json": JSON.stringify(data.shots), "styles.json": JSON.stringify(data.styles) };
        if (sky !== undefined) files["sky.json"] = sky;
        vi.stubGlobal(
            "fetch",
            vi.fn(async (url: string) => {
                const text = files[url.replace("pack://planets/", "")];
                return text === undefined ? new Response("", { status: 404 }) : new Response(text, { status: 200 });
            })
        );
    }

    it("warns once of everything in it that cannot be used, and uses the rest", async () => {
        serve(JSON.stringify({ stars: { bright: 400, dust: 7, glitter: 1 } }));
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        expect((await loadPlanetPack("pack://planets/")).sky).toEqual({ ...SKY_DEFAULTS, bright: 400 });
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toContain("stars.dust must be between 0 and 1");
        expect(warn.mock.calls[0][0]).toContain("stars.glitter is not a setting");
        warn.mockRestore();
    });

    it("takes a sky.json that is not JSON as no file at all", async () => {
        serve("{ stars: ");
        expect((await loadPlanetPack("pack://planets/")).sky).toEqual(SKY_DEFAULTS);
    });
});
