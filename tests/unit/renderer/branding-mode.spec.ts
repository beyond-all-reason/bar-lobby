// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

const { theme } = vi.hoisted(() => ({ theme: { setEnabled: vi.fn() } }));

// Reactive, as the real store is: the mode's answers are computed from it.
vi.mock("@renderer/store/infos.store", async () => {
    const { reactive } = await vi.importActual<typeof import("vue")>("vue");
    return { infosStore: reactive({ branding: undefined as Record<string, unknown> | undefined }) };
});
vi.mock("@renderer/logic/theme", () => ({ themeLogic: theme }));
vi.mock("@renderer/assets/assetFiles", () => ({ backgroundImages: { a: "bundled.jpg" }, introVideos: { a: "bundled.mp4" } }));
vi.mock("@renderer/assets/images/BARLogoFull.png?url", () => ({ default: "bundled-logo.png" }));
vi.mock("@renderer/assets/images/logo.svg?url", () => ({ default: "bundled-mark.svg" }));

import { brandingLogic } from "@renderer/logic/branding";
import { infosStore } from "@renderer/store/infos.store";
import { toBarUrl } from "@shared/bar-url";

const infos = infosStore as unknown as { branding: Record<string, unknown> | undefined };

const burn = toBarUrl("/install/assets/branding/textures/tenebrium-burn.png");
const smoke = toBarUrl("/install/assets/branding/textures/tenebrium-smoke (2).webp");
const pack = { logoFull: "pack-logo.png", theme: { "--bg": "#000" }, backgrounds: ["pack.jpg"], intro: [], fonts: [], textures: [smoke, burn] };

describe("branding mode", () => {
    beforeEach(() => {
        infos.branding = undefined;
        theme.setEnabled.mockReset();
        brandingLogic.setBrandedMode(true);
    });

    it("is unbranded with no pack, and answers no for every feature", () => {
        expect(brandingLogic.isBranded.value).toBe(false);
        expect(brandingLogic.packInstalled.value).toBe(false);
        expect(brandingLogic.has("theme")).toBe(false);
        expect(brandingLogic.logoFull()).toBe("bundled-logo.png");
        expect(brandingLogic.backgroundPool()).toEqual(["bundled.jpg"]);
        expect(brandingLogic.texture("tenebrium-burn")).toBeUndefined();
    });

    it("finds a pack texture by its file name without the extension", () => {
        infos.branding = pack;

        expect(brandingLogic.texture("tenebrium-burn")).toBe(burn);
        expect(brandingLogic.texture("tenebrium-smoke (2)")).toBe(smoke);
        expect(brandingLogic.texture("tenebrium-burn.png")).toBeUndefined();
        expect(brandingLogic.texture("textures")).toBeUndefined();
        expect(brandingLogic.texture("missing")).toBeUndefined();
    });

    it("has no textures when the pack has none", () => {
        infos.branding = { ...pack, textures: [] };

        expect(brandingLogic.has("textures")).toBe(false);
        expect(brandingLogic.texture("tenebrium-burn")).toBeUndefined();
    });

    it("is branded with a pack, and says which features the pack provides", () => {
        infos.branding = pack;

        expect(brandingLogic.isBranded.value).toBe(true);
        expect(brandingLogic.has("theme")).toBe(true);
        expect(brandingLogic.has("logo")).toBe(true);
        expect(brandingLogic.has("backgrounds")).toBe(true);
        expect(brandingLogic.has("intro")).toBe(false);
        expect(brandingLogic.has("textures")).toBe(true);
        expect(brandingLogic.has("planets")).toBe(false);
        expect(brandingLogic.logoFull()).toBe("pack-logo.png");
        expect(brandingLogic.backgroundPool()).toEqual(["pack.jpg"]);
    });

    it("gives the planets folder's base URL only when the pack has one and branded mode is on", () => {
        const base = toBarUrl("/install/assets/branding/planets/");
        infos.branding = { ...pack, planets: base };

        expect(brandingLogic.has("planets")).toBe(true);
        expect(brandingLogic.planetsBase()).toBe(base);

        brandingLogic.setBrandedMode(false);
        expect(brandingLogic.has("planets")).toBe(false);
        expect(brandingLogic.planetsBase()).toBeUndefined();
    });

    it("looks unbranded with the pack installed when branded mode is off, theme included", () => {
        infos.branding = pack;
        brandingLogic.setBrandedMode(false);

        expect(brandingLogic.packInstalled.value).toBe(true);
        expect(brandingLogic.isBranded.value).toBe(false);
        expect(brandingLogic.has("theme")).toBe(false);
        expect(brandingLogic.logoFull()).toBe("bundled-logo.png");
        expect(brandingLogic.backgroundPool()).toEqual(["bundled.jpg"]);
        expect(brandingLogic.texture("tenebrium-burn")).toBeUndefined();
        expect(theme.setEnabled).toHaveBeenLastCalledWith(false);

        brandingLogic.setBrandedMode(true);
        expect(theme.setEnabled).toHaveBeenLastCalledWith(true);
    });
});
