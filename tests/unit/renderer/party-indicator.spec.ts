// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The party indicator of the top right cluster: that what it opens is a route the client has, and that it stays in
// reach where the cluster is put away. Nothing else in the client leads to the party view, so a link to a route that is not there
// would leave the party out of reach.

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import type { RouteRecordRaw } from "vue-router";
import { routes } from "vue-router/auto-routes";
import type { PartyState } from "tachyon-protocol/types";

const connectionStore = vi.hoisted(() => ({ isAuthenticated: true, isConnected: true, isReconnecting: false }));

vi.mock("@renderer/router", () => ({ router: { push: vi.fn() } }));
vi.mock("@renderer/store/connection.store", () => ({ connectionStore }));
vi.mock("@renderer/store/chat.store", () => ({ chatStore: { partyChats: new Map(), userChats: new Map() } }));
vi.mock("@renderer/store/settings.store", () => ({ settingsStore: { devMode: false, fullscreen: false } }));
vi.mock("@renderer/store/tachyon.store", () => ({ tachyonStore: {} }));
vi.mock("@renderer/store/me.store", () => ({ me: { userId: "me", username: "Me" } }));
vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { logoFull: () => "logo.png" } }));

const { partyActions } = await import("@renderer/store/party.store");
const PartyIndicator = (await import("@renderer/components/navbar/PartyIndicator.vue")).default;
const NavBar = (await import("@renderer/components/navbar/NavBar.vue")).default;

const PARTY_VIEW = "/profile/party";

// The client's own routes, so the link is followed to what is really there, with an empty page in place of each view.
const Page = defineComponent({ render: () => h("div") });
function withoutViews(records: readonly RouteRecordRaw[]): RouteRecordRaw[] {
    return records.map((record) => ({ ...record, component: Page, children: withoutViews(record.children ?? []) }) as RouteRecordRaw);
}

function makeParty(id: string, members: string[], invited: string[] = []): PartyState {
    return {
        id,
        members: members.map((userId) => ({ userId, joinedAt: 0 })),
        invited: invited.map((userId) => ({ userId, invitedAt: 0 })),
        maxMembers: 4,
    };
}

async function atHome() {
    const router = createRouter({ history: createMemoryHistory(), routes: withoutViews(routes) });
    await router.push("/play/menu");

    return router;
}

let mounted: { unmount: () => void } | undefined;

async function showIndicator() {
    const router = await atHome();
    const indicator = mount(PartyIndicator, { global: { plugins: [router] } });
    mounted = indicator;

    return { router, indicator };
}

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    partyActions.clear();
    connectionStore.isReconnecting = false;
});

describe("the party indicator", () => {
    it("is not shown to a player with no party and no invite", async () => {
        const { indicator } = await showIndicator();

        expect(indicator.find("button").exists()).toBe(false);
    });

    it("opens the party view, a route the client has", async () => {
        partyActions.set(makeParty("party", ["me", "friend"]), "me");
        const { router, indicator } = await showIndicator();

        await indicator.find("button").trigger("click");
        await flushPromises();

        const arrived = router.currentRoute.value;
        expect(arrived.path).toBe(PARTY_VIEW);
        // A path no view stands behind matches no route.
        expect(arrived.matched.at(-1)?.path).toBe(PARTY_VIEW);
        // Neither kept to development nor asking for a log-in of its own: the party is reached wherever the indicator shows.
        expect(arrived.meta.devOnly).toBeFalsy();
        expect(arrived.meta.onlineOnly).toBeFalsy();
    });
});

describe("the top right cluster", () => {
    it("keeps the party indicator in reach where the cluster is put away and Settings stands alone", async () => {
        partyActions.set(makeParty("party", ["friend"], ["me"]), "me");
        const router = await atHome();
        const bar = mount(NavBar, {
            props: { settingsOnly: true },
            global: {
                plugins: [router],
                provide: { settingsOpen: ref(false), exitOpen: ref(false) },
                directives: { tooltip: {}, "click-away": {} },
                stubs: { Icon: true, ServerStatus: true, DownloadsButton: true, Downloads: true, Friends: true, Messages: true, Exit: true, ActiveBattleVideo: true },
            },
        });
        mounted = bar;

        const corner = bar.find(".cluster.alone");

        expect(corner.find(".party-indicator button").exists()).toBe(true);

        await corner.find(".party-indicator button").trigger("click");
        await flushPromises();

        expect(router.currentRoute.value.path).toBe(PARTY_VIEW);
    });
});
