// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Config } from "@main/services/config.service";

const push = vi.hoisted(() => vi.fn());
const openInBrowser = vi.hoisted(() => vi.fn());
vi.mock("vue-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("@renderer/api/shell", () => ({ shellApi: { openInBrowser } }));
vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { logoFull: () => "bar://pack/logo-full.svg", backgroundPool: () => ["a.jpg", "b.jpg"] } }));

const { configActions } = await import("@renderer/store/config.store");
const { default: PremiumScreen } = await import("@renderer/components/premium/PremiumScreen.vue");

describe("the premium screen", () => {
    let screen: ReturnType<typeof mount>;
    const button = (label: string) => screen.findAll("button").find((candidate) => candidate.text() === label)!;

    beforeEach(() => {
        vi.clearAllMocks();
        configActions.set({ premiumUrl: "https://example.com/premium" } as Config);
        screen = mount(PremiumScreen);
    });

    afterEach(() => screen.unmount());

    it("shows the branding layer's logo, and the features as a list", () => {
        expect(screen.find(".logo").attributes("src")).toBe("bar://pack/logo-full.svg");
        expect(screen.findAll(".words li").length).toBeGreaterThan(0);
    });

    it("opens the configured link and stays", async () => {
        await button("Where To Buy").trigger("click");

        expect(openInBrowser).toHaveBeenCalledExactlyOnceWith("https://example.com/premium");
        expect(push).not.toHaveBeenCalled();
    });

    it("leaves for the main menu on its button, opening nothing", async () => {
        await button("Return to main menu").trigger("click");

        expect(push).toHaveBeenCalledExactlyOnceWith("/play/menu");
        expect(openInBrowser).not.toHaveBeenCalled();
    });

    it("leaves for the main menu on Escape", () => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));

        expect(push).toHaveBeenCalledExactlyOnceWith("/play/menu");
    });
});
