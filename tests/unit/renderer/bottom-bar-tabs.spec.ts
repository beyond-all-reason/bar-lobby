// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import type { RouteRecordRaw } from "vue-router";
import { routes } from "vue-router/auto-routes";
import type { Info } from "@main/services/info.service";
import type { Settings } from "@main/services/settings.service";
import { Edition, editionFeatures } from "@shared/edition";

// The bar's neighbours are not what is tested: the campaign it continues, and the battle the skirmish tab sets up.
vi.mock("@renderer/logic/campaign-flow", () => ({ campaignFlowLogic: { open: vi.fn() }, campaignUnderWay: { value: undefined } }));
const { setSelectingGameMode } = vi.hoisted(() => ({ setSelectingGameMode: vi.fn() }));
vi.mock("@renderer/logic/battle", () => ({ battleLogic: { setSelectingGameMode } }));

const { infosActions } = await import("@renderer/store/infos.store");
const { settingsActions } = await import("@renderer/store/settings.store");
const BottomBar = (await import("@renderer/components/chrome/BottomBar.vue")).default;

// The client's own routes, so each tab is offered on what its route really says, with an empty page in place of each view.
const Page = defineComponent({ render: () => h("div") });
function withoutViews(records: readonly RouteRecordRaw[]): RouteRecordRaw[] {
    return records.map((record) => ({ ...record, component: Page, children: withoutViews(record.children ?? []) }) as RouteRecordRaw);
}

const EVERY_PLAYER = ["Campaign", "Skirmish", "Matchmaking", "Scenarios"];
const DEVELOPMENT_ONLY = ["Custom Lobbies", "Content Scenarios", "Custom Campaigns", "Tournaments"];

let bar: ReturnType<typeof mount> | undefined;
async function showPlay(edition: Edition, devMode: boolean) {
    infosActions.set({ edition, features: editionFeatures(edition) } as Info);
    settingsActions.changed({ devMode } as Partial<Settings>);
    const router = createRouter({ history: createMemoryHistory(), routes: withoutViews(routes) });
    await router.push("/play/menu");
    bar = mount(BottomBar, { global: { plugins: [router], provide: { exitOpen: ref(false) } } });
    await flushPromises();

    return { router, tabs: bar.findAll(".sub-tab") };
}

describe.each<Edition>(["steam", "standalone"])("the Play tabs in the %s edition", (edition) => {
    afterEach(() => {
        bar?.unmount();
        bar = undefined;
    });

    it.each([false, true])("offer the campaign with dev mode %s", async (devMode) => {
        const { router, tabs } = await showPlay(edition, devMode);
        const campaign = tabs.find((tab) => tab.text() === "Campaign");

        await campaign?.trigger("click");
        await flushPromises();

        expect(router.currentRoute.value.path).toBe("/play/campaign");
    });

    it("open the game mode selector from the skirmish tab", async () => {
        setSelectingGameMode.mockClear();
        const { tabs } = await showPlay(edition, false);

        await tabs.find((tab) => tab.text() === "Skirmish")?.trigger("click");

        expect(setSelectingGameMode).toHaveBeenCalledExactlyOnceWith(true);
    });

    it("leave the development tabs out with dev mode off", async () => {
        const { tabs } = await showPlay(edition, false);

        expect(tabs.map((tab) => tab.text())).toEqual(EVERY_PLAYER);
    });

    it("offer the development tabs as well with dev mode on", async () => {
        const { tabs } = await showPlay(edition, true);

        expect(tabs.map((tab) => tab.text()).sort()).toEqual([...EVERY_PLAYER, ...DEVELOPMENT_ONLY].sort());
    });
});
