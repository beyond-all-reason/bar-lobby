// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toBarUrl } from "@shared/bar-url";

const { dirs, files, readdirSync, readFileSync, paths, electronApp, log } = vi.hoisted(() => {
    const dirs = new Map<string, string[]>();
    const files = new Map<string, string>();

    return {
        dirs,
        files,
        readdirSync: vi.fn((dir: string) => {
            const names = dirs.get(dir);
            if (!names) {
                throw Object.assign(new Error(`ENOENT: ${dir}`), { code: "ENOENT" });
            }

            return names;
        }),
        readFileSync: vi.fn((file: string) => {
            const text = files.get(file);
            if (text === undefined) {
                throw Object.assign(new Error(`ENOENT: ${file}`), { code: "ENOENT" });
            }

            return text;
        }),
        paths: { assets: "" },
        electronApp: { isPackaged: true },
        log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    };
});

vi.mock("electron", () => ({ app: electronApp }));
vi.mock("fs", () => ({ default: { readdirSync, readFileSync } }));
vi.mock("@main/config/app", () => ({ getAssetsPath: () => paths.assets }));
vi.mock("@main/utils/logger", () => ({ logger: () => log }));

const brandingDir = (assets: string) => path.join(assets, "branding");

describe("branding", () => {
    beforeEach(() => {
        vi.resetModules();
        vi.unstubAllEnvs();
        dirs.clear();
        files.clear();
        readdirSync.mockClear();
        readFileSync.mockClear();
        Object.values(log).forEach((fn) => fn.mockClear());
        paths.assets = path.resolve("/install/assets");
        electronApp.isPackaged = true;
    });

    const load = () => import("@main/config/branding");

    it("has nothing to replace without a branding folder", async () => {
        const { getBranding, getBrandingWindowIcon } = await load();

        expect(getBranding()).toEqual({ logoFull: undefined, logoMark: undefined, theme: undefined, backgrounds: [], intro: [], fonts: [], textures: [] });
        expect(getBrandingWindowIcon()).toBeUndefined();
    });

    it("serves the folder's files as bar:// URLs and gives main the window icon's path", async () => {
        const dir = brandingDir(paths.assets);
        dirs.set(dir, ["logo-full.png", "window-icon.png", "backgrounds", "intro", "textures"]);
        dirs.set(path.join(dir, "backgrounds"), ["sky.jpg"]);
        dirs.set(path.join(dir, "intro"), ["2-studio.mp4", "1-publisher.mp4"]);
        dirs.set(path.join(dir, "textures"), ["tenebrium-burn.png", "notes.txt"]);
        const { getBranding, getBrandingWindowIcon } = await load();

        expect(getBranding()).toEqual({
            logoFull: toBarUrl(path.join(dir, "logo-full.png")),
            logoMark: undefined,
            theme: undefined,
            backgrounds: [toBarUrl(path.join(dir, "backgrounds/sky.jpg"))],
            intro: [toBarUrl(path.join(dir, "intro/1-publisher.mp4")), toBarUrl(path.join(dir, "intro/2-studio.mp4"))],
            fonts: [],
            textures: [toBarUrl(path.join(dir, "textures/tenebrium-burn.png"))],
        });
        expect(getBrandingWindowIcon()).toBe(path.join(dir, "window-icon.png"));
    });

    it("reads the folder once for the same assets directory, and again once it moves", async () => {
        const { getBranding } = await load();
        getBranding();
        getBranding();
        // The pack and each of its folders.
        expect(readdirSync).toHaveBeenCalledTimes(5);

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

    it("gives the theme's accepted tokens and the fonts as bar:// URLs, and logs what was rejected", async () => {
        const dir = brandingDir(paths.assets);
        dirs.set(dir, ["theme.json", "fonts"]);
        dirs.set(path.join(dir, "fonts"), ["Some Font-400-normal.woff2", "Some Font-700-italic.ttf"]);
        files.set(path.join(dir, "theme.json"), JSON.stringify({ tokens: { "--bg": "#123456", "--space-md": "12px", "--image": "url(a.png)", Bad: "1px" } }));
        const { getBranding } = await load();

        expect(getBranding()).toEqual({
            logoFull: undefined,
            logoMark: undefined,
            theme: { "--bg": "#123456", "--space-md": "12px" },
            backgrounds: [],
            intro: [],
            fonts: [toBarUrl(path.join(dir, "fonts/Some Font-400-normal.woff2")), toBarUrl(path.join(dir, "fonts/Some Font-700-italic.ttf"))],
            textures: [],
        });
        expect(log.info).toHaveBeenCalledWith(expect.stringContaining("2 tokens accepted, 2 rejected"));
        expect(log.warn).toHaveBeenCalledWith("Theme token --image rejected: calls url(), which is not allowed");
        expect(log.warn).toHaveBeenCalledWith("Theme token Bad rejected: not a custom property name");
    });

    it("reads the theme file once for the same assets directory", async () => {
        const dir = brandingDir(paths.assets);
        dirs.set(dir, ["theme.json"]);
        files.set(path.join(dir, "theme.json"), JSON.stringify({ tokens: { "--bg": "#123456" } }));
        const { getBranding } = await load();
        getBranding();
        getBranding();

        expect(readFileSync).toHaveBeenCalledTimes(1);
    });

    it("has no theme when the file is not JSON, has no tokens object, accepts nothing or cannot be read", async () => {
        const dir = brandingDir(paths.assets);
        dirs.set(dir, ["theme.json"]);
        for (const text of ["{ not json", JSON.stringify({ colours: {} }), JSON.stringify({ tokens: { "--image": "url(a.png)" } }), undefined]) {
            vi.resetModules();
            log.warn.mockClear();
            if (text === undefined) files.clear();
            else files.set(path.join(dir, "theme.json"), text);
            const { getBranding } = await load();

            expect(getBranding().theme).toBeUndefined();
            expect(log.warn).toHaveBeenCalled();
        }
    });

    it("hands over the missions folder's presentation material, checked, and says how much there is", async () => {
        const dir = brandingDir(paths.assets);
        const mission = (id: string) => path.join(dir, "missions", "sample-campaign", id);
        dirs.set(dir, ["missions"]);
        dirs.set(path.join(dir, "missions"), ["sample-campaign"]);
        dirs.set(path.join(dir, "missions", "sample-campaign"), ["mission01", "mission02"]);
        dirs.set(mission("mission01"), ["mission.json", "intel.png"]);
        files.set(path.join(mission("mission01"), "mission.json"), JSON.stringify({ version: 1, briefing: { objectives: ["Take the ridge"], intel: { picture: "intel.png" } } }));
        files.set(path.join(mission("mission02"), "mission.json"), JSON.stringify({ version: 1, objectives: ["In the wrong place"] }));
        const { getBranding } = await load();

        expect(getBranding().missions).toEqual({
            "sample-campaign": {
                language: {},
                missions: {
                    mission01: { language: {}, briefing: { frames: [], objectives: ["Take the ridge"], intel: { picture: toBarUrl(path.join(mission("mission01"), "intel.png")) }, arsenal: [] } },
                },
            },
        });
        expect(log.info).toHaveBeenCalledWith(expect.stringContaining("1 mission in 1 campaign"));
        expect(log.info).toHaveBeenCalledWith(`Branding from ${dir}: 1 mission presentation`);
        expect(log.warn).toHaveBeenCalledWith('Ignoring missions/sample-campaign/mission02/mission.json: (root) must NOT have additional properties (got "objectives")');
    });

    it("has no mission presentations without a missions folder, or with nothing usable in it", async () => {
        const dir = brandingDir(paths.assets);
        dirs.set(dir, ["logo-mark.svg"]);
        expect((await load()).getBranding().missions).toBeUndefined();

        vi.resetModules();
        dirs.set(dir, ["missions"]);
        dirs.set(path.join(dir, "missions"), ["sample-campaign"]);
        expect((await load()).getBranding().missions).toBeUndefined();
    });

    it("gives the planets folder as a base bar:// URL when it holds its world file, and nothing otherwise", async () => {
        const dir = brandingDir(paths.assets);
        dirs.set(dir, ["planets"]);
        dirs.set(path.join(dir, "planets"), ["world.json", "a-planet"]);
        const { getBranding } = await load();

        expect(getBranding().planets).toBe(toBarUrl(path.join(dir, "planets") + path.sep));

        vi.resetModules();
        dirs.set(path.join(dir, "planets"), ["shots.json"]);
        expect((await load()).getBranding().planets).toBeUndefined();
    });
});
