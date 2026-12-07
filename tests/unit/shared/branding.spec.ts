// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { resolveBrandingFiles } from "@shared/branding";

describe("resolveBrandingFiles", () => {
    it("finds nothing in an empty or missing folder", () => {
        expect(resolveBrandingFiles([], [])).toEqual({ files: { backgrounds: [] }, ignored: [] });
    });

    it("takes one file per slot", () => {
        const { files, ignored } = resolveBrandingFiles(["logo-full.png", "logo-mark.svg", "window-icon.png", "backgrounds"], ["b.jpg", "a.webp"]);

        expect(files).toEqual({ logoFull: "logo-full.png", logoMark: "logo-mark.svg", windowIcon: "window-icon.png", backgrounds: ["backgrounds/a.webp", "backgrounds/b.jpg"] });
        expect(ignored).toEqual([]);
    });

    it("prefers a slot's earlier extensions", () => {
        expect(resolveBrandingFiles(["logo-full.png", "logo-full.svg"], []).files.logoFull).toBe("logo-full.svg");
    });

    it("matches extensions without regard to case", () => {
        expect(resolveBrandingFiles(["logo-full.PNG"], ["Sky.JPG"]).files).toEqual({ logoFull: "logo-full.PNG", backgrounds: ["backgrounds/Sky.JPG"] });
    });

    it("reports files that fit no slot", () => {
        const { files, ignored } = resolveBrandingFiles(["logo-full.png", "logo-full.svg", "window-icon.svg", "notes.txt"], ["sky.jpg", "sky.jpg.license"]);

        expect(files).toEqual({ logoFull: "logo-full.svg", backgrounds: ["backgrounds/sky.jpg"] });
        expect(ignored).toEqual(["logo-full.png", "window-icon.svg", "notes.txt", "backgrounds/sky.jpg.license"]);
    });
});
