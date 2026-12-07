// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { resolveBrandingFiles } from "@shared/branding";

const noFolders = { backgrounds: [], intro: [] };

describe("resolveBrandingFiles", () => {
    it("finds nothing in an empty or missing folder", () => {
        expect(resolveBrandingFiles([], noFolders)).toEqual({ files: { backgrounds: [], intro: [] }, ignored: [] });
    });

    it("takes one file per slot and every file in each folder", () => {
        const { files, ignored } = resolveBrandingFiles(["logo-full.png", "logo-mark.svg", "window-icon.png", "backgrounds", "intro"], {
            backgrounds: ["b.jpg", "a.webp"],
            intro: ["studio.webm", "publisher.mp4"],
        });

        expect(files).toEqual({
            logoFull: "logo-full.png",
            logoMark: "logo-mark.svg",
            windowIcon: "window-icon.png",
            backgrounds: ["backgrounds/a.webp", "backgrounds/b.jpg"],
            intro: ["intro/publisher.mp4", "intro/studio.webm"],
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
        expect(resolveBrandingFiles(["logo-full.PNG"], { ...noFolders, backgrounds: ["Sky.JPG"] }).files).toEqual({ logoFull: "logo-full.PNG", backgrounds: ["backgrounds/Sky.JPG"], intro: [] });
    });

    it("reports files that fit nothing", () => {
        const { files, ignored } = resolveBrandingFiles(["logo-full.png", "logo-full.svg", "window-icon.svg", "notes.txt"], {
            backgrounds: ["sky.jpg", "sky.jpg.license"],
            intro: ["intro.mkv"],
        });

        expect(files).toEqual({ logoFull: "logo-full.svg", backgrounds: ["backgrounds/sky.jpg"], intro: [] });
        expect(ignored).toEqual(["logo-full.png", "window-icon.svg", "notes.txt", "backgrounds/sky.jpg.license", "intro/intro.mkv"]);
    });
});
