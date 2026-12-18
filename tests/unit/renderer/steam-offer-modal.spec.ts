// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimeVue from "primevue/config";

const push = vi.hoisted(() => vi.fn());

vi.mock("@renderer/audio/audio", () => ({ audioApi: { play: vi.fn() } }));
vi.mock("vue-router", () => ({ useRouter: () => ({ push, currentRoute: { value: { path: "/play/campaign" } } }) }));

const SteamOfferModal = (await import("@renderer/components/campaign/SteamOfferModal.vue")).default;

// Every way the client has of opening something outside itself: the shell bridge, and a window of the browser's own.
const shell = {
    openStateDir: vi.fn(),
    openAssetsDir: vi.fn(),
    openSettingsFile: vi.fn(),
    openStartScript: vi.fn(),
    openReplaysDir: vi.fn(),
    showReplayInFolder: vi.fn(),
    openInBrowser: vi.fn(),
    openConfigFile: vi.fn(),
};
Object.defineProperty(window, "shell", { value: shell, writable: false });
const openWindow = vi.spyOn(window, "open").mockImplementation(() => null);

function expectNothingOpened() {
    for (const open of Object.values(shell)) expect(open).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
}

describe("the campaign announcement of an edition without official content", () => {
    let host: HTMLElement;
    let modal: ReturnType<typeof mount>;

    // The dialog is drawn in the app's wrapper, not where it is mounted.
    beforeEach(async () => {
        vi.clearAllMocks();
        host = document.createElement("div");
        host.id = "wrapper";
        document.body.appendChild(host);
        modal = mount(SteamOfferModal, { attachTo: host, global: { plugins: [PrimeVue] } });
        await flushPromises();
    });

    afterEach(() => {
        modal.unmount();
        host.remove();
    });

    it("says the campaign is coming to Steam, and no more", () => {
        expect(host.querySelector(".title")?.textContent?.trim()).toBe("Campaign");
        expect(host.querySelector("h5")?.textContent).toBe("Coming soon to Steam");
        expect(host.querySelector("p")?.textContent).toBe("The campaign and its training missions are coming to Beyond All Reason on Steam.");
    });

    it("has one button, back to the main menu, and no link", () => {
        const buttons = [...host.querySelectorAll("button")];

        expect(buttons.map((button) => button.textContent?.trim())).toEqual(["Main menu"]);
        expect(host.querySelectorAll("a, [href]")).toHaveLength(0);
    });

    it("leaves on its button without opening anything", async () => {
        host.querySelector("button")?.click();
        await flushPromises();

        expect(modal.emitted("leave")).toHaveLength(1);
        expectNothingOpened();
    });

    it("leaves on its close button without opening anything", async () => {
        host.querySelector<HTMLElement>(".close")?.click();
        await flushPromises();

        expect(modal.emitted("leave")).toHaveLength(1);
        expectNothingOpened();
    });

    it("leaves on Escape without opening anything", async () => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        await flushPromises();

        expect(modal.emitted("leave")).toHaveLength(1);
        expectNothingOpened();
    });
});
