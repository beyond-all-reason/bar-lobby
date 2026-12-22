// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// That the party view arrives on the page when it is opened by a player who is already in a party.
//
// The client shows its views one at a time through a Transition that lets the view before leave first, a KeepAlive and
// a Suspense that puts up its fallback at once (App.vue). A view that waits there, and whose wait ends while the view
// before is still leaving, is never put on the page: the view before goes and nothing takes its place. Each member and
// each invitee of the party used to await the look-up of its player in setup, a wait a few milliseconds long, so the
// party view opened as an empty page to anyone who was in a party. The same arrangement is built here, with a leave
// that ends when the test says so.

import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import { defineComponent, h, KeepAlive, shallowRef, Suspense, Transition } from "vue";
import type { Component } from "vue";
import type { PartyState } from "tachyon-protocol/types";

const names: Record<string, string> = { me: "Me", friend: "Friend", other: "Other", late: "Late" };

vi.mock("@renderer/store/me.store", () => ({ me: { userId: "me" } }));
vi.mock("@renderer/logic/party", () => ({ partyLogic: { markSeen: vi.fn() } }));
vi.mock("@renderer/store/chat.store", () => ({ chatStore: { partyChats: new Map() } }));
vi.mock("@renderer/store/matchmaking.store", () => ({
    matchmakingStore: { playlists: [], selectedQueue: "" },
    queueContent: () => ({ engines: [], games: [], maps: [] }),
    matchmaking: {},
    MatchmakingStatus: { Idle: "Idle" },
    getPlaylistName: () => "",
}));
vi.mock("@renderer/composables/usePartySizeMatchmaking", () => ({ usePartySizeMatchmaking: () => ({ partyTooLarge: false }), getPartySize: () => 0 }));
// The players' table answers as the real one does: later, not at once.
vi.mock("@renderer/store/db", () => ({
    db: { users: { each: vi.fn(), get: vi.fn(async (userId: string) => ({ userId, username: names[userId] })) } },
}));
// A look-up kept current by the real composable needs a database; this one asks once and fills in the answer.
vi.mock("@renderer/composables/useDexieLiveQuery", async () => {
    const { shallowRef } = await import("vue");
    const ask = (querier: () => unknown) => {
        const value = shallowRef<unknown>();
        void Promise.resolve(querier()).then((answer) => (value.value = answer));
        return value;
    };
    return { useDexieLiveQuery: ask, useDexieLiveQueryWithDeps: (_deps: unknown, querier: () => unknown) => ask(querier) };
});
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const { partyActions } = await import("@renderer/store/party.store");
const PartyView = (await import("@renderer/views/profile/party.vue")).default;

function makeParty(id: string, members: string[], invited: string[] = []): PartyState {
    return {
        id,
        members: members.map((userId) => ({ userId, joinedAt: 0 })),
        invited: invited.map((userId) => ({ userId, invitedAt: 0 })),
        maxMembers: 4,
    };
}

const ViewBefore = defineComponent({ name: "ViewBefore", render: () => h("div", { class: "view-before" }) });

// The views as App.vue shows them, with a leave that lasts until `finishLeave` is called.
function showViews() {
    const shown = shallowRef<Component>(ViewBefore);
    let finishLeave: (() => void) | undefined;
    let waits = 0;

    const Views = defineComponent({
        render: () =>
            h("div", { class: "views" }, [
                h(
                    Transition,
                    { mode: "out-in", css: false, onLeave: (_el: Element, done: () => void) => (finishLeave = done) },
                    {
                        // The Suspense is handed to the KeepAlive as a template hands it over: as it is, not in a slot.
                        default: () => h(KeepAlive, null, [h(Suspense, { timeout: 0, onFallback: () => waits++ }, { default: () => h(shown.value), fallback: () => h("div") })]),
                    }
                ),
            ]),
    });

    const views = mount(Views, {
        global: {
            plugins: [PrimeVue],
            directives: { "in-view": {}, tooltip: {} },
            // The Transition is the real one: the test tools put a stand-in for it unless told not to.
            stubs: { transition: false, ChatPanel: true, QueueDownloadsModal: true, DownloadContentButton: true, ReportUserIcon: true, Icon: true },
        },
    });

    return {
        views,
        open: (view: Component) => (shown.value = view),
        finishLeave: () => finishLeave?.(),
        isLeaving: () => finishLeave !== undefined,
        // How many times a view has made the Suspense turn to its fallback.
        waits: () => waits,
    };
}

let mounted: { unmount: () => void } | undefined;

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    partyActions.clear();
});

describe("opening the party view", () => {
    it("puts it on the page for a player in a party, whose members' names are looked up while the view before leaves", async () => {
        partyActions.set(makeParty("party", ["me", "friend", "other"], ["late"]), "me");
        const { views, open, finishLeave, isLeaving } = showViews();
        mounted = views;
        await flushPromises();
        expect(views.find(".view-before").exists()).toBe(true);

        open(PartyView);
        // Every look-up has answered by now, and the view before has not yet gone.
        await flushPromises();
        expect(isLeaving()).toBe(true);

        finishLeave();
        await flushPromises();

        expect(views.find(".view-before").exists()).toBe(false);
        expect(views.find(".party-container").exists()).toBe(true);
        expect(views.findAll(".party-member").map((member) => member.text())).toEqual(["Me", "Friend", "Other"]);
        expect(views.findAll(".party-invitee").map((invitee) => invitee.text())).toEqual(["Late"]);
    });

    it("does not make the views wait: nothing in it awaits in setup", async () => {
        partyActions.set(makeParty("party", ["me", "friend"], ["late"]), "me");
        const { views, open, finishLeave, waits } = showViews();
        mounted = views;
        await flushPromises();

        open(PartyView);
        await flushPromises();
        finishLeave();
        await flushPromises();

        expect(waits()).toBe(0);
    });
});
