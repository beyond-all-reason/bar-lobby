// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Nebulae are no longer drawn, but a pack's world may still list them. Such a world must load as before, with
// nothing said. That nothing is drawn for one can only be seen on screen.

import { afterEach, describe, expect, it, vi } from "vitest";
import { loadPlanetPack } from "@renderer/scene3d/pack";
import { sceneData } from "./fixture";

/** The made-up world with a group of nebulae of its own added to the one nebula it already has. */
function worldWithNebulae() {
    const data = sceneData();
    data.world.groups.push({ id: "clouds", name: "Clouds", color: "#7755cc" });
    data.world.bodies.push(
        { id: "veil", name: "Veil", kind: "nebula", group: "clouds", position: [-40, 3, -100], radius: 25 },
        { id: "drift", name: "Drift", kind: "nebula", group: "clouds", position: [20, -4, 90], radius: 25 }
    );
    return data;
}

describe("a world that still lists nebulae", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("loads from a pack with no warning and no error, the nebulae still in its data", async () => {
        const data = worldWithNebulae();
        const files: Record<string, string> = { "world.json": JSON.stringify(data.world), "shots.json": JSON.stringify(data.shots), "styles.json": JSON.stringify(data.styles) };
        vi.stubGlobal(
            "fetch",
            vi.fn(async (url: string) => {
                const text = files[url.replace("pack://planets/", "")];
                return text === undefined ? new Response("", { status: 404 }) : new Response(text, { status: 200 });
            })
        );
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const pack = await loadPlanetPack("pack://planets/");
        expect(pack.data.world.bodies.filter((body) => body.kind === "nebula").map((body) => body.id)).toEqual(["haze", "veil", "drift"]);
        expect(warn).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
        warn.mockRestore();
        error.mockRestore();
    });
});
