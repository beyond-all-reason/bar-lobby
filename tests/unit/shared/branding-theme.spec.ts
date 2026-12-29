// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { parseBrandingTheme, THEME_MAX_VALUE_LENGTH } from "@shared/branding-theme";

const theme = (tokens: unknown) => JSON.stringify({ tokens });

describe("parseBrandingTheme", () => {
    it("accepts custom properties with plain values and allowed functions", () => {
        const tokens = {
            "--bg": "#123456",
            "--surface-1": "rgba(1, 2, 3, 0.5)",
            "--space-md": "12px",
            "--font-body": '"Some Font", sans-serif',
            "--line-height-tight": "1.3",
            "--accent-mix": "color-mix(in srgb, var(--bg) 40%, transparent)",
            "--panel-fill": "linear-gradient(to bottom, hsl(10 20% 30%), hsla(10, 20%, 30%, 0.5))",
            "--size-fluid": "clamp(10px, calc(2vw + 4px), max(12px, min(20px, 3vh)))",
            "--glow": "radial-gradient(circle, RGB(1 2 3 / 50%) 0%, transparent 70%)",
        };

        expect(parseBrandingTheme(theme(tokens))).toEqual({ tokens, rejected: [] });
    });

    it("rejects names that are not lowercase custom properties", () => {
        const result = parseBrandingTheme(theme({ bg: "#123456", "--Bg": "#123456", "--bg-": "#123456", "---bg": "#123456", "--b g": "#123456", "--ok": "#123456" }));

        expect(result).toEqual({
            tokens: { "--ok": "#123456" },
            rejected: ["bg", "--Bg", "--bg-", "---bg", "--b g"].map((name) => ({ name, reason: "not a custom property name" })),
        });
    });

    it("rejects values that are not short plain strings", () => {
        const result = parseBrandingTheme(
            theme({
                "--number": 12,
                "--empty": "  ",
                "--long": "1".repeat(THEME_MAX_VALUE_LENGTH + 1),
                "--longest": "1".repeat(THEME_MAX_VALUE_LENGTH),
                "--semicolon": "red; background: blue",
                "--quote": "'Some Font'",
                "--braces": "{ }",
                "--escape": "\\75 rl(x)",
            })
        );

        expect(result).toEqual({
            tokens: { "--longest": "1".repeat(THEME_MAX_VALUE_LENGTH) },
            rejected: [
                { name: "--number", reason: "not a string" },
                { name: "--empty", reason: "empty" },
                { name: "--long", reason: `longer than ${THEME_MAX_VALUE_LENGTH} characters` },
                { name: "--semicolon", reason: "contains a character that is not allowed" },
                { name: "--quote", reason: "contains a character that is not allowed" },
                { name: "--braces", reason: "contains a character that is not allowed" },
                { name: "--escape", reason: "contains a character that is not allowed" },
            ],
        });
    });

    it("rejects functions that are not on the list", () => {
        const result = parseBrandingTheme(
            theme({
                "--image": "url(http//example.com/a.png)",
                "--upper": "URL(a.png)",
                "--nested": "calc(var(--x) + attr(data-size))",
                "--vendor": "-webkit-gradient(linear)",
                "--image-set": "image-set(a 1x)",
            })
        );

        expect(result).toEqual({
            tokens: {},
            rejected: [
                { name: "--image", reason: "calls url(), which is not allowed" },
                { name: "--upper", reason: "calls URL(), which is not allowed" },
                { name: "--nested", reason: "calls attr(), which is not allowed" },
                { name: "--vendor", reason: "calls -webkit-gradient(), which is not allowed" },
                { name: "--image-set", reason: "calls image-set(), which is not allowed" },
            ],
        });
    });

    it("treats a file that is not JSON as unusable", () => {
        expect(parseBrandingTheme('{ "tokens": ')).toEqual({ unusable: expect.stringMatching(/^not valid JSON/) });
        expect(parseBrandingTheme("")).toEqual({ unusable: expect.stringMatching(/^not valid JSON/) });
    });

    it("treats a file without a tokens object as unusable", () => {
        for (const text of ["{}", "[]", "null", '"--bg"', '{ "tokens": null }', '{ "tokens": [] }', '{ "tokens": "#123456" }', '{ "Tokens": {} }']) {
            expect(parseBrandingTheme(text)).toEqual({ unusable: 'no "tokens" object' });
        }
    });

    it("gives an empty theme for an empty tokens object", () => {
        expect(parseBrandingTheme(theme({}))).toEqual({ tokens: {}, rejected: [] });
    });
});
