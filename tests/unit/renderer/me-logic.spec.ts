// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserSelfEventData } from "tachyon-protocol/types";

const api = vi.hoisted(() => ({
    tachyonRequest: vi.fn(),
    handlers: new Map<string, (data: unknown) => unknown>(),
}));

vi.mock("@renderer/api/tachyon", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@renderer/api/tachyon")>()),
    tachyonRequest: api.tachyonRequest,
    onTachyonEvent: (commandId: string, handler: (data: unknown) => unknown) => {
        api.handlers.set(commandId, handler);

        return () => {};
    },
}));
vi.mock("@renderer/api/auth", () => ({ authApi: { getIdentity: vi.fn(async () => undefined) } }));
vi.mock("@renderer/store/db", () => ({ db: { users: { where: () => ({ modify: async () => 0 }), put: vi.fn() } } }));
vi.mock("@renderer/store/battleHistory.store", () => ({ battleHistoryActions: { recordBattleEnded: vi.fn() } }));
vi.mock("@renderer/store/users.store", () => ({ subsManager: { setList: vi.fn(), clearAllFromList: vi.fn() } }));

const { provideUi } = await import("@renderer/logic/ui");
const { friendsLogic, initMeLogic } = await import("@renderer/logic/me");
const { me, meActions } = await import("@renderer/store/me.store");
const { subsManager } = await import("@renderer/store/users.store");
const { battleHistoryActions } = await import("@renderer/store/battleHistory.store");
const { onWentOffline } = await import("@renderer/utils/offline-signal");

const ui = {
    matchWaiting: vi.fn(),
    queuesJoined: vi.fn(),
    queueListFailed: vi.fn(),
    userSubscribeFailed: vi.fn(),
    userUnsubscribeFailed: vi.fn(),
    friendListFailed: vi.fn(),
    contentDownloadFailed: vi.fn(),
    contentRemovalFailed: vi.fn(),
    gameDownloadFailed: vi.fn(),
    gameLaunchFailed: vi.fn(),
    mapDownloadFailed: vi.fn(),
    botOptionsNotApplied: vi.fn(),
    battleContentRequired: vi.fn(),
};

const emit = (commandId: string, data: unknown) => api.handlers.get(commandId)?.(data);

describe("me logic", () => {
    beforeAll(async () => {
        provideUi(ui);
        await initMeLogic();
    });

    beforeEach(() => {
        vi.clearAllMocks();
        api.tachyonRequest.mockReset();
        meActions.setFriends([], [], []);
    });

    it("takes identity and friends from user/self and watches them", async () => {
        await emit("user/self", {
            user: { userId: "u-me", username: "tester", friendIds: ["a"], outgoingFriendRequest: [{ to: "b" }], incomingFriendRequest: [{ from: "c" }] },
        } as unknown as UserSelfEventData);

        expect(me.userId).toBe("u-me");
        expect([...me.friendUserIds]).toEqual(["a"]);
        expect([...me.outgoingFriendRequestUserIds]).toEqual(["b"]);
        expect([...me.incomingFriendRequestUserIds]).toEqual(["c"]);
        expect(subsManager.setList).toHaveBeenCalledWith(["a", "b", "c"], expect.any(Symbol));
    });

    it("replaces watched users when user/self removes friends or clears the lists", async () => {
        await emit("user/self", {
            user: { userId: "u-me", username: "tester", friendIds: ["a", "b"], outgoingFriendRequest: [], incomingFriendRequest: [] },
        } as unknown as UserSelfEventData);

        await emit("user/self", {
            user: { userId: "u-me", username: "tester", friendIds: ["b"], outgoingFriendRequest: [], incomingFriendRequest: [] },
        } as unknown as UserSelfEventData);

        expect(subsManager.setList).toHaveBeenLastCalledWith(["b"], expect.any(Symbol));

        await emit("user/self", {
            user: { userId: "u-me", username: "tester", friendIds: [], outgoingFriendRequest: [], incomingFriendRequest: [] },
        } as unknown as UserSelfEventData);

        expect(subsManager.setList).toHaveBeenLastCalledWith([], expect.any(Symbol));
    });

    it("replaces watched users when fetchFriendList drops removed friends or returns empty lists", async () => {
        meActions.setFriends(["a", "b"], ["c"], ["d"]);
        api.tachyonRequest.mockResolvedValueOnce({
            type: "response",
            status: "success",
            data: {
                friends: [{ userId: "b" }],
                outgoingPendingRequests: [],
                incomingPendingRequests: [{ from: "e" }],
            },
        });

        await friendsLogic.fetchFriendList();

        expect(subsManager.setList).toHaveBeenLastCalledWith(["b", "e"], expect.any(Symbol));

        api.tachyonRequest.mockResolvedValueOnce({
            type: "response",
            status: "success",
            data: {
                friends: [],
                outgoingPendingRequests: [],
                incomingPendingRequests: [],
            },
        });

        await friendsLogic.fetchFriendList();

        expect(subsManager.setList).toHaveBeenLastCalledWith([], expect.any(Symbol));
    });

    it.each([
        ["acceptRequest", "incoming"],
        ["rejectRequest", "incoming"],
        ["cancelRequest", "outgoing"],
    ] as const)("drops the request and its subscription even when %s fails", async (action, side) => {
        meActions.setFriends(["kept"], side === "outgoing" ? ["x"] : [], side === "incoming" ? ["x"] : []);
        api.tachyonRequest.mockRejectedValue(new Error("refused"));

        await expect(friendsLogic[action]("x")).rejects.toThrow("refused");

        expect(me.incomingFriendRequestUserIds.has("x")).toBe(false);
        expect(me.outgoingFriendRequestUserIds.has("x")).toBe(false);
        expect(subsManager.setList).toHaveBeenLastCalledWith(["kept"], expect.any(Symbol));
    });

    it("keeps subscriptions synced on friend mutations and events", async () => {
        api.tachyonRequest.mockResolvedValue({ type: "response", status: "success", data: {} });

        await friendsLogic.sendRequest("out-1");
        expect(subsManager.setList).toHaveBeenLastCalledWith(["out-1"], expect.any(Symbol));

        emit("friend/requestReceived", { from: "in-1" });
        expect(subsManager.setList).toHaveBeenLastCalledWith(["out-1", "in-1"], expect.any(Symbol));

        await friendsLogic.acceptRequest("in-1");
        expect(subsManager.setList).toHaveBeenLastCalledWith(["in-1", "out-1"], expect.any(Symbol));

        emit("friend/requestRejected", { from: "out-1" });
        expect(subsManager.setList).toHaveBeenLastCalledWith(["in-1"], expect.any(Symbol));

        await friendsLogic.remove("in-1");
        expect(subsManager.setList).toHaveBeenLastCalledWith([], expect.any(Symbol));
    });

    it("keeps the friend and hands the failure back when removing fails", async () => {
        meActions.setFriends(["x"], [], []);
        api.tachyonRequest.mockRejectedValue(new Error("refused"));

        await expect(friendsLogic.remove("x")).rejects.toThrow("refused");

        expect(me.friendUserIds.has("x")).toBe(true);
    });

    it("reports a friend list that fails to load", async () => {
        api.tachyonRequest.mockRejectedValue(new Error("refused"));

        await expect(friendsLogic.fetchFriendList()).resolves.toBeUndefined();

        expect(ui.friendListFailed).toHaveBeenCalledOnce();
    });

    it("drops the friend subscriptions on going offline", async () => {
        await emit("user/self", { user: { userId: "u-me", friendIds: ["a"], outgoingFriendRequest: [], incomingFriendRequest: [] } } as unknown as UserSelfEventData);
        const friendsList = vi.mocked(subsManager.setList).mock.calls[0][1];

        onWentOffline.dispatch();

        expect(subsManager.clearAllFromList).toHaveBeenCalledWith(friendsList);
    });

    it("records ended battles in the history", () => {
        const ended = { battleId: "b-1" };

        emit("battle/ended", ended);

        expect(battleHistoryActions.recordBattleEnded).toHaveBeenCalledWith(ended);
    });
});
