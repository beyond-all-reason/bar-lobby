// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toBarUrl } from "@shared/bar-url";

const { dirs, readdirSync, paths, electronApp } = vi.hoisted(() => {
    const dirs = new Map<string, string[]>();

    return {
        dirs,
        readdirSync: vi.fn((dir: string) => {
            const names = dirs.get(dir);
            if (!names) {
                throw Object.assign(new Error(`ENOENT: ${dir}`), { code: "ENOENT" });
            }

            return names;
        }),
        paths: { assets: "" },
        electronApp: { isPackaged: true },
    };
});

vi.mock("electron", () => ({ app: electronApp }));
vi.mock("fs", () => ({ default: { readdirSync } }));
vi.mock("@main/config/app", () => ({ getAssetsPath: () => paths.assets }));
vi.mock("@main/utils/logger", () => ({ logger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }));

const brandingDir = (assets: string) => path.join(assets, "branding");

describe("branding", () => {
    beforeEach(() => {
        vi.resetModules();
        vi.unstubAllEnvs();
        dirs.clear();
        readdirSync.mockClear();
        paths.assets = path.resolve("/install/assets");
        electronApp.isPackaged = true;
    });

    const load = () => import("@main/config/branding");

    it("has nothing to replace without a branding folder", async () => {
        const { getBranding, getBrandingWindowIcon } = await load();

        expect(getBranding()).toEqual({ logoFull: undefined, logoMark: undefined, backgrounds: [] });
        expect(getBrandingWindowIcon()).toBeUndefined();
    });

    it("serves the folder's files as bar:// URLs and gives main the window icon's path", async () => {
        const dir = brandingDir(paths.assets);
        dirs.set(dir, ["logo-full.png", "window-icon.png", "backgrounds"]);
        dirs.set(path.join(dir, "backgrounds"), ["sky.jpg"]);
        const { getBranding, getBrandingWindowIcon } = await load();

        expect(getBranding()).toEqual({
            logoFull: toBarUrl(path.join(dir, "logo-full.png")),
            logoMark: undefined,
            backgrounds: [toBarUrl(path.join(dir, "backgrounds/sky.jpg"))],
        });
        expect(getBrandingWindowIcon()).toBe(path.join(dir, "window-icon.png"));
    });

    it("reads the folder once for the same assets directory, and again once it moves", async () => {
        const { getBranding } = await load();
        getBranding();
        getBranding();
        expect(readdirSync).toHaveBeenCalledTimes(2);

        paths.assets = path.resolve("/elsewhere");
        dirs.set(brandingDir(paths.assets), ["logo-mark.svg"]);

        expect(getBranding().logoMark).toBe(toBarUrl(path.join(brandingDir(paths.assets), "logo-mark.svg")));
    });

    it("honours BAR_BRANDING_PATH only in development", async () => {
        vi.stubEnv("BAR_BRANDING_PATH", "/my/branding");
        expect((await load()).getBrandingPath()).toBe(brandingDir(paths.assets));

        vi.resetModules();
        electronApp.isPackaged = false;
        expect((await load()).getBrandingPath()).toBe(path.resolve("/my/branding"));
    });
});
