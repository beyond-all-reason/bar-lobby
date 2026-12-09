// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

const offer = vi.hoisted(() => vi.fn());
vi.mock("@renderer/logic/account-link", () => ({ accountLinkLogic: { offer } }));

import { runBeforeOnlineSteps } from "@renderer/logic/before-online";

describe("before-online steps", () => {
    it("goes straight on with no steps", async () => {
        const info = vi.spyOn(console, "info").mockImplementation(() => {});

        await runBeforeOnlineSteps([]);

        expect(info).not.toHaveBeenCalled();
        info.mockRestore();
    });

    it("runs each step, in order", async () => {
        const info = vi.spyOn(console, "info").mockImplementation(() => {});

        await runBeforeOnlineSteps([{ kind: "noop" }, { kind: "noop" }]);

        expect(info).toHaveBeenCalledTimes(2);
        info.mockRestore();
    });

    it("waits for the answer to the offer to link before going on", async () => {
        let answer!: () => void;
        offer.mockReturnValueOnce(new Promise<void>((resolve) => (answer = resolve)));
        const info = vi.spyOn(console, "info").mockImplementation(() => {});

        const running = runBeforeOnlineSteps([{ kind: "offerLink", localName: "Hectate" }, { kind: "noop" }]);
        await Promise.resolve();

        expect(offer).toHaveBeenCalledWith("Hectate");
        expect(info).not.toHaveBeenCalled();
        answer();
        await running;
        expect(info).toHaveBeenCalledOnce();
        info.mockRestore();
    });
});
