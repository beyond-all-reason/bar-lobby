// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { resolveBrandingFiles } from "@shared/branding";

const noFolders = { backgrounds: [], intro: [], fonts: [], textures: [] };

describe("resolveBrandingFiles", () => {
    it("finds nothing in an empty or missing folder", () => {
        expect(resolveBrandingFiles([], noFolders)).toEqual({ files: { backgrounds: [], intro: [], fonts: [], textures: [] }, ignored: [] });
    });

    it("takes one file per slot and every file in each folder", () => {
        const { files, ignored } = resolveBrandingFiles(["logo-full.png", "logo-mark.svg", "window-icon.png", "backgrounds", "intro"], {
            backgrounds: ["b.jpg", "a.webp"],
            intro: ["studio.webm", "publisher.mp4"],
            fonts: [],
            textures: [],
        });

        expect(files).toEqual({
            logoFull: "logo-full.png",
            logoMark: "logo-mark.svg",
            windowIcon: "window-icon.png",
            backgrounds: ["backgrounds/a.webp", "backgrounds/b.jpg"],
            intro: ["intro/publisher.mp4", "intro/studio.webm"],
            fonts: [],
            textures: [],
        });
        expect(ignored).toEqual([]);
    });

    it("orders a folder by name, with numbers compared as numbers", () => {
        expect(resolveBrandingFiles([], { ...noFolders, intro: ["10-game.mp4", "2-studio.mp4", "1-publisher.mp4"] }).files.intro).toEqual([
            "intro/1-publisher.mp4",
            "intro/2-studio.mp4",
            "intro/10-game.mp4",
        ]);
    });

    it("prefers a slot's earlier extensions", () => {
        expect(resolveBrandingFiles(["logo-full.png", "logo-full.svg"], noFolders).files.logoFull).toBe("logo-full.svg");
    });

    it("matches extensions without regard to case", () => {
        expect(resolveBrandingFiles(["logo-full.PNG"], { ...noFolders, backgrounds: ["Sky.JPG"] }).files).toEqual({
            logoFull: "logo-full.PNG",
            backgrounds: ["backgrounds/Sky.JPG"],
            intro: [],
            fonts: [],
            textures: [],
        });
    });

    it("reports files that fit nothing", () => {
        const { files, ignored } = resolveBrandingFiles(["logo-full.png", "logo-full.svg", "window-icon.svg", "notes.txt"], {
            backgrounds: ["sky.jpg", "sky.jpg.license"],
            intro: ["intro.mkv"],
            fonts: [],
            textures: [],
        });

        expect(files).toEqual({ logoFull: "logo-full.svg", backgrounds: ["backgrounds/sky.jpg"], intro: [], fonts: [], textures: [] });
        expect(ignored).toEqual(["logo-full.png", "window-icon.svg", "notes.txt", "backgrounds/sky.jpg.license", "intro/intro.mkv"]);
    });

    it("takes a theme file and the font files", () => {
        const { files, ignored } = resolveBrandingFiles(["theme.json", "theme.txt", "fonts"], {
            ...noFolders,
            fonts: ["Some Font-700-normal.ttf", "Some Font-400-normal.woff2", "Other-400-italic.otf", "Some Font-400-normal.woff", "OFL.txt"],
        });

        expect(files).toEqual({
            theme: "theme.json",
            backgrounds: [],
            intro: [],
            fonts: ["fonts/Other-400-italic.otf", "fonts/Some Font-400-normal.woff2", "fonts/Some Font-700-normal.ttf"],
            textures: [],
        });
        expect(ignored).toEqual(["theme.txt", "fonts/OFL.txt", "fonts/Some Font-400-normal.woff"]);
    });

    it("takes the texture images and ignores anything else in their folder", () => {
        const { files, ignored } = resolveBrandingFiles(["textures"], {
            ...noFolders,
            textures: ["smoke.webp", "burn.png", "burn.png.license", "glow.JPG", "notes.txt"],
        });

        expect(files.textures).toEqual(["textures/burn.png", "textures/glow.JPG", "textures/smoke.webp"]);
        expect(ignored).toEqual(["textures/burn.png.license", "textures/notes.txt"]);
    });

    it("takes the planets folder as a whole when it holds its world file", () => {
        const { files, ignored } = resolveBrandingFiles(["planets"], noFolders, ["world.json", "shots.json", "some-planet"]);

        expect(files.planets).toBe("planets");
        expect(ignored).toEqual([]);
    });

    it("reports a planets folder without its world file as ignored", () => {
        const { files, ignored } = resolveBrandingFiles(["planets"], noFolders, ["shots.json"]);

        expect(files.planets).toBeUndefined();
        expect(ignored).toEqual(["planets"]);
    });
});
