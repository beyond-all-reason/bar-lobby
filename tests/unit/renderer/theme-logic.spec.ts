// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { infos } = vi.hoisted(() => ({ infos: { branding: undefined as { theme?: Record<string, string> } | undefined } }));

vi.mock("@renderer/store/infos.store", () => ({ infosStore: infos }));

const root = () => document.documentElement.style;

describe("themeLogic", () => {
    let stylesheet: HTMLStyleElement;

    beforeEach(() => {
        vi.resetModules();
        stylesheet = document.createElement("style");
        stylesheet.textContent = ":root { --bg: #000000; --space-md: 1px; }";
        document.head.appendChild(stylesheet);
        root().cssText = "";
        infos.branding = { theme: { "--bg": "#123456", "--space-md": "12px" } };
    });

    afterEach(() => {
        stylesheet.remove();
        vi.restoreAllMocks();
    });

    const load = async () => (await import("@renderer/logic/theme")).themeLogic;

    it("applies the install's theme on the document root when it starts", async () => {
        const themeLogic = await load();
        themeLogic.init();

        expect(themeLogic.enabled.value).toBe(true);
        expect(root().getPropertyValue("--bg")).toBe("#123456");
        expect(root().getPropertyValue("--space-md")).toBe("12px");
    });

    it("takes the tokens off again when turned off, and puts them back when turned on", async () => {
        const themeLogic = await load();
        themeLogic.init();

        themeLogic.toggle();
        expect(themeLogic.enabled.value).toBe(false);
        expect(root().getPropertyValue("--bg")).toBe("");
        expect(root().getPropertyValue("--space-md")).toBe("");

        themeLogic.toggle();
        expect(themeLogic.enabled.value).toBe(true);
        expect(root().getPropertyValue("--bg")).toBe("#123456");
    });

    it("leaves inline properties it did not set alone", async () => {
        root().setProperty("--progress", "40%");
        const themeLogic = await load();
        themeLogic.init();
        themeLogic.setEnabled(false);

        expect(root().getPropertyValue("--progress")).toBe("40%");
    });

    it("does nothing without a theme, and cannot be turned on", async () => {
        infos.branding = {};
        const themeLogic = await load();
        themeLogic.init();
        themeLogic.setEnabled(true);

        expect(themeLogic.hasTheme()).toBe(false);
        expect(themeLogic.enabled.value).toBe(false);
        expect(root().cssText).toBe("");
    });

    it("still applies a token the stylesheet does not define, and says so once", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        infos.branding = { theme: { "--bg": "#123456", "--not-in-stylesheet": "3px" } };
        const themeLogic = await load();
        themeLogic.init();
        themeLogic.toggle();
        themeLogic.toggle();

        expect(root().getPropertyValue("--not-in-stylesheet")).toBe("3px");
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("--not-in-stylesheet"));
    });
});
