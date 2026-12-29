// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

/**
 * An install can replace the client's design tokens with a `theme.json` in its branding folder:
 * `{ "tokens": { "--token-name": "value", … } }`. Each entry is checked on its own, so one bad value
 * costs only that token.
 *
 * The checks are strict because the file comes from disk. The renderer applies the values with
 * `style.setProperty`, so a value cannot break out of its declaration, but a function such as `url()`
 * could make the client fetch something. Only plain characters and the functions below can get through.
 */

export type BrandingTheme = { tokens: Record<string, string>; rejected: { name: string; reason: string }[] };

export const THEME_MAX_VALUE_LENGTH = 200;

export const THEME_FUNCTIONS = ["rgb", "rgba", "hsl", "hsla", "color-mix", "calc", "var", "min", "max", "clamp", "linear-gradient", "radial-gradient"] as const;

// `--` and then lowercase words joined by hyphens, such as `--surface-1` or `--space-md`.
const NAME = /^--[a-z0-9]+(-[a-z0-9]+)*$/;
const ALLOWED_CHARACTERS = /^[A-Za-z0-9 #%.,()/+*\-_"]*$/;
const FUNCTION_CALL = /([A-Za-z_-][A-Za-z0-9_-]*)\(/g;

function checkValue(value: unknown): string | undefined {
    if (typeof value !== "string") return "not a string";
    if (!value.trim()) return "empty";
    if (value.length > THEME_MAX_VALUE_LENGTH) return `longer than ${THEME_MAX_VALUE_LENGTH} characters`;
    if (!ALLOWED_CHARACTERS.test(value)) return "contains a character that is not allowed";
    const allowed: readonly string[] = THEME_FUNCTIONS;
    for (const [, fn] of value.matchAll(FUNCTION_CALL)) {
        if (!allowed.includes(fn.toLowerCase())) return `calls ${fn}(), which is not allowed`;
    }

    return undefined;
}

/**
 * Reads the text of a theme file. A file that is not JSON, or has no `tokens` object, is unusable as a
 * whole; otherwise every entry is either accepted or rejected with a reason.
 */
export function parseBrandingTheme(text: string): BrandingTheme | { unusable: string } {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch (error) {
        return { unusable: `not valid JSON (${error instanceof Error ? error.message : String(error)})` };
    }
    const tokens = parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as { tokens?: unknown }).tokens : undefined;
    if (tokens === null || typeof tokens !== "object" || Array.isArray(tokens)) {
        return { unusable: 'no "tokens" object' };
    }

    const theme: BrandingTheme = { tokens: {}, rejected: [] };
    for (const [name, value] of Object.entries(tokens)) {
        const reason = NAME.test(name) ? checkValue(value) : "not a custom property name";
        if (reason) {
            theme.rejected.push({ name, reason });
        } else {
            theme.tokens[name] = value as string;
        }
    }

    return theme;
}
