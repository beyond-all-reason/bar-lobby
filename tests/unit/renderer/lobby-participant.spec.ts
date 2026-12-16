// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { TachyonIpcError, TachyonRequestError } from "@renderer/api/tachyon";
import LobbyParticipant from "@renderer/components/lobbies/LobbyParticipant.vue";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reactive, ref } from "vue";

const stubs = vi.hoisted(() => ({
    sendRequest: vi.fn(),
    acceptRequest: vi.fn(),
    alert: vi.fn(),
    push: vi.fn(),
}));

const meState = vi.hoisted(() => ({
    userId: "1",
    friendUserIds: new Set<string>(),
    outgoingFriendRequestUserIds: new Set<string>(),
    incomingFriendRequestUserIds: new Set<string>(),
}));

vi.mock("vue-router", () => ({ useRouter: () => ({ push: stubs.push }) }));
vi.mock("@renderer/i18n", () => ({ useTypedI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@renderer/api/notifications", () => ({ notificationsApi: { alert: stubs.alert } }));
vi.mock("@renderer/store/db", () => ({ db: { users: { get: vi.fn().mockResolvedValue(undefined) } } }));
vi.mock("@renderer/store/lobby.store", () => ({ lobby: { requestKickBan: vi.fn(), requestAppointBoss: vi.fn() } }));
vi.mock("@renderer/store/me.store", () => ({ me: meState }));
vi.mock("@renderer/logic/me", () => ({
    friendsLogic: {
        sendRequest: stubs.sendRequest,
        acceptRequest: stubs.acceptRequest,
    },
}));

interface MenuItem {
    label: string;
    command?: () => Promise<void> | void;
    items?: MenuItem[];
}

const ContextMenuStub = {
    name: "ContextMenu",
    props: ["model"],
    template: "<div />",
};

function render(playerId = "42") {
    return mount(LobbyParticipant, {
        props: {
            player: { id: playerId } as never,
            isBoss: false,
        },
        global: {
            provide: { toggleMessages: ref(vi.fn()) },
            stubs: {
                TeamParticipant: { template: "<div><slot /></div>" },
                ContextMenu: ContextMenuStub,
                Icon: true,
            },
        },
    });
}

function menuItems(wrapper: ReturnType<typeof render>): MenuItem[] {
    return wrapper.findComponent({ name: "ContextMenu" }).props("model") as MenuItem[];
}

type SendRequestReason = TachyonRequestError<"friend/sendRequest">["reason"];
const failedSend = (reason: SendRequestReason) => ({ type: "response", commandId: "friend/sendRequest", messageId: "1", status: "failed", reason }) as const;

describe("LobbyParticipant friend menu actions", () => {
    beforeEach(() => {
        const fresh = reactive({
            friendUserIds: new Set<string>(),
            outgoingFriendRequestUserIds: new Set<string>(),
            incomingFriendRequestUserIds: new Set<string>(),
        });
        meState.userId = "1";
        meState.friendUserIds = fresh.friendUserIds;
        meState.outgoingFriendRequestUserIds = fresh.outgoingFriendRequestUserIds;
        meState.incomingFriendRequestUserIds = fresh.incomingFriendRequestUserIds;
        stubs.sendRequest.mockReset();
        stubs.acceptRequest.mockReset();
        stubs.alert.mockReset();
    });

    it("sends a friend request without alerting on success", async () => {
        stubs.sendRequest.mockResolvedValue(undefined);
        const wrapper = render("42");

        const item = menuItems(wrapper).find((m) => m.label === "lobby.components.battle.playerParticipant.addFriend");
        expect(item).toBeDefined();

        await item!.command!();
        await flushPromises();

        expect(stubs.sendRequest).toHaveBeenCalledWith("42");
        expect(stubs.alert).not.toHaveBeenCalled();
    });

    it.each<[SendRequestReason, string]>([
        ["already_in_friendlist", "lobby.navbar.friends.notifications.errors.alreadyFriends"],
        ["outgoing_capacity_reached", "lobby.navbar.friends.notifications.errors.outgoingCapacityReached"],
    ])("catches %s rejection and shows an error alert instead of an unhandled rejection", async (reason, expectedText) => {
        stubs.sendRequest.mockRejectedValue(new TachyonRequestError("friend/sendRequest", failedSend(reason)));
        const wrapper = render("42");

        const item = menuItems(wrapper).find((m) => m.label === "lobby.components.battle.playerParticipant.addFriend")!;
        await expect(item.command!()).resolves.toBeUndefined();
        await flushPromises();

        expect(stubs.alert).toHaveBeenCalledWith({ text: expectedText, severity: "error" });
    });

    it("catches IPC errors and shows the generic friend error alert", async () => {
        stubs.sendRequest.mockRejectedValue(new TachyonIpcError("friend/sendRequest", new Error("Not connected")));
        const wrapper = render("42");

        const item = menuItems(wrapper).find((m) => m.label === "lobby.components.battle.playerParticipant.addFriend")!;
        await expect(item.command!()).resolves.toBeUndefined();
        await flushPromises();

        expect(stubs.alert).toHaveBeenCalledWith({ text: "lobby.navbar.friends.notifications.errors.generic", severity: "error" });
    });

    it("hides Add friend for existing friends and outgoing requests", () => {
        meState.friendUserIds.add("42");
        expect(menuItems(render("42")).some((m) => m.label === "lobby.components.battle.playerParticipant.addFriend")).toBe(false);

        meState.friendUserIds.clear();
        meState.outgoingFriendRequestUserIds.add("42");
        expect(menuItems(render("42")).some((m) => m.label === "lobby.components.battle.playerParticipant.addFriend")).toBe(false);
    });

    it("shows Accept friend request for incoming requests and alerts on failure", async () => {
        meState.incomingFriendRequestUserIds.add("42");
        stubs.acceptRequest.mockRejectedValue(new TachyonIpcError("friend/acceptRequest", new Error("offline")));
        const wrapper = render("42");

        const acceptItem = menuItems(wrapper).find((m) => m.label === "lobby.components.battle.battleResults.acceptFriendRequest");
        expect(acceptItem).toBeDefined();
        expect(menuItems(wrapper).some((m) => m.label === "lobby.components.battle.playerParticipant.addFriend")).toBe(false);

        await expect(acceptItem!.command!()).resolves.toBeUndefined();
        await flushPromises();

        expect(stubs.acceptRequest).toHaveBeenCalledWith("42");
        expect(stubs.alert).toHaveBeenCalledWith({
            text: "lobby.navbar.friends.notifications.errors.failedToAccept",
            severity: "error",
        });
    });
});
