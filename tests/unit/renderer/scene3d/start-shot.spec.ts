// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The rig slows the push-in by the name of the shot it ends on. That name is the campaign flow's to choose, and the
// two are not the same piece of code: the flow is outside the scene's folder and may not reach into it. This holds
// them together, so a renamed shot fails here and not silently on screen.

import { describe, expect, it, vi } from "vitest";
import { START_SHOT } from "@renderer/scene3d/rig";
import { sceneData } from "./fixture";

vi.mock("@renderer/api/singleplayer", () => ({ singleplayerApi: { onSaveChanged: vi.fn(), onSuspendedChanged: vi.fn(), onMissionEnded: vi.fn() } }));
vi.mock("@renderer/logic/scene", () => ({ LANDING: "landing", setContentPictures: () => undefined }));

const { campaignFlow, placement } = await import("@renderer/logic/campaign-flow");

describe("the start shot", () => {
    it("is the shot the campaign flow places the scene on as a mission starts", () => {
        campaignFlow.tutorial = { source: "official", rootId: "made-up" };
        campaignFlow.step = "start";

        expect(placement.value.shot).toBe(START_SHOT);

        // And on no other step.
        for (const step of ["hub", "overview", "briefing", "debrief", "results"] as const) {
            campaignFlow.step = step;
            expect(placement.value.shot, step).not.toBe(START_SHOT);
        }
    });

    it("is a shot of the test world", () => {
        expect(sceneData().shots.shots[START_SHOT]).toBeDefined();
    });
});
