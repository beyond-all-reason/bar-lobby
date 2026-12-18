// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { backgroundPool: () => ["a.jpg", "b.jpg", "c.jpg"], has: () => false, planetsBase: () => undefined } }));

import { currentBackground } from "@renderer/logic/background";
import { interfaceShown, resetScene, same, scene, setContentPictures, show } from "@renderer/logic/scene";

const landing = { shot: "landing", body: "home" };
const overview = { shot: "overview", body: "planet-a", site: "mission-1" };

describe("scene", () => {
    beforeEach(() => {
        resetScene();
        currentBackground.value = "a.jpg";
    });

    it("compares placements by shot, body and site", () => {
        expect(same(landing, { ...landing })).toBe(true);
        expect(same(overview, { ...overview, site: "mission-2" })).toBe(false);
        expect(same(null, landing)).toBe(false);
    });

    it("keeps the menu picture behind the landing shot", () => {
        show(landing, { cut: true });

        expect(scene.to).toEqual(landing);
        expect(scene.phase).toBe("arrived");
        expect(currentBackground.value).toBe("a.jpg");
    });

    it("shows a second, different picture behind any other shot, and the menu picture again on landing", () => {
        show(landing, { cut: true });
        show(overview);
        const campaign = currentBackground.value;

        expect(campaign).not.toBe("a.jpg");
        expect(scene.phase).toBe("arrived");

        show({ shot: "briefing", body: "planet-b", site: "mission-8" });
        expect(currentBackground.value).toBe(campaign);

        show(landing);
        expect(currentBackground.value).toBe("a.jpg");
    });

    it("waits before setting off when held, and arrives when the same placement is asked for without a hold", () => {
        show(landing, { cut: true });
        show(overview, { hold: true });

        expect(scene.phase).toBe("held");
        expect(currentBackground.value).toBe("a.jpg");

        show(overview);
        expect(scene.phase).toBe("arrived");
        expect(currentBackground.value).not.toBe("a.jpg");
    });

    it("draws the interface of the placement asked for at once: a still picture has no trip to keep it back", () => {
        expect(interfaceShown(landing)).toBe(false);

        show(landing, { cut: true });
        expect(scene.travelling).toBe(false);
        expect(interfaceShown(landing)).toBe(true);

        show(overview);
        expect(scene.travelling).toBe(false);
        expect(interfaceShown(overview)).toBe(true);
        expect(interfaceShown(landing)).toBe(false);
        expect(interfaceShown(null)).toBe(false);
    });

    it("draws nothing while held, and the interface of the held placement once it is let go", () => {
        show(landing, { cut: true });
        show(overview, { hold: true });
        expect(interfaceShown(overview)).toBe(false);
        expect(interfaceShown(landing)).toBe(false);

        show(overview);
        expect(interfaceShown(overview)).toBe(true);
    });

    it("lets the last request win over a hold", () => {
        show(overview, { hold: true });
        show(landing);

        expect(scene.to).toEqual(landing);
        expect(scene.phase).toBe("arrived");
    });

    it("does nothing when asked for where it already is", () => {
        show(overview);
        const before = currentBackground.value;
        currentBackground.value = "changed-by-hand.jpg";
        show(overview);

        expect(currentBackground.value).toBe("changed-by-hand.jpg");
        expect(before).not.toBe("changed-by-hand.jpg");
    });

    it("shows the content's own picture for a placement when it has one", () => {
        show(landing, { cut: true });
        setContentPictures((to) => (to.site === "mission-1" ? "mission.jpg" : undefined));
        show(overview);
        expect(currentBackground.value).toBe("mission.jpg");

        show({ shot: "overview", body: "planet-a", site: "mission-2" });
        expect(currentBackground.value).not.toBe("mission.jpg");
        expect(currentBackground.value).not.toBe("a.jpg");
    });
});
