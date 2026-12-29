// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getStatus: vi.fn(), begin: vi.fn(), confirm: vi.fn(), cancel: vi.fn(), dismissPrompt: vi.fn() }));
const reconnectAfterLink = vi.hoisted(() => vi.fn());

vi.mock("@renderer/api/auth", () => ({ accountLinkApi: api }));
vi.mock("@renderer/logic/connection", () => ({ connectionLogic: { reconnectAfterLink } }));

import { accountLinkLogic } from "@renderer/logic/account-link";
import { accountLinkActions, accountLinkStore } from "@renderer/store/account-link.store";
import { connectionActions } from "@renderer/store/connection.store";

const success = (data?: unknown) => ({ status: "success", data });
const candidates = { steamName: "Steam", barName: "Bar" };

beforeEach(() => {
    vi.resetAllMocks();
    api.cancel.mockResolvedValue(success());
    accountLinkActions.set({ step: "idle" });
});

describe("linking accounts", () => {
    it.each([true, false])("goes back to being online or not (%s) as before the link, though main ends the session first", async (wantsConnection) => {
        connectionActions.set({ wantsConnection });
        api.confirm.mockImplementation(async () => {
            connectionActions.set({ wantsConnection: false });
            return success();
        });

        await accountLinkLogic.confirm();

        expect(reconnectAfterLink).toHaveBeenCalledWith(wantsConnection);
        expect(accountLinkStore.flow.step).toBe("done");
    });

    it("cancels the sign-in when closed while the browser is open, and ignores how it ends once another has started", async () => {
        let endFirst!: (result: unknown) => void;
        api.begin.mockReturnValueOnce(new Promise((resolve) => (endFirst = resolve)));
        const first = accountLinkLogic.start();

        accountLinkLogic.close();
        expect(api.cancel).toHaveBeenCalled();

        let finishSecond!: (result: unknown) => void;
        api.begin.mockReturnValueOnce(new Promise((resolve) => (finishSecond = resolve)));
        const second = accountLinkLogic.start();
        endFirst({ status: "failed", reason: "cancelled" });
        await first;
        expect(accountLinkStore.flow.step).toBe("signingIn");

        finishSecond(success(candidates));
        await second;
        expect(accountLinkStore.flow).toEqual({ step: "confirm", candidates });
    });
});
