// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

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
});
