// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The look of a site's mark (see stage/siteMark.ts), which is the theme's to set: the mark is drawn in the scene,
// but its colours, sizes and timing are the interface's tokens, the `--site-marker-*` ones, so the stylesheet gives
// them and the pack's theme may put its own in their place as for any other part.
//
// Tokens are text, and a theme's are the pack's text. Nothing of it reaches the scene as it stands: a colour is
// worked out by the browser and then has to be one of the few exact forms it writes colours in; a number has to be
// a plain one, with its unit, and is kept within limits. Whatever is not is left at what the code has here.

/** Red, green and blue as the screen has them, and how opaque, each 0 to 1. */
export type MarkColour = [number, number, number, number];

export interface MarkLook {
    /** How wide the ring is on the ground, edge to edge, as a share of the planet's radius. */
    size: number;
    /** How wide the fainter ring round it is, the same way. Nothing is drawn of one no wider than the ring. */
    haloSize: number;
    /** The least and most the ring may be across on screen, in the stage's pixels, however far the camera is. */
    sizeMin: number;
    sizeMax: number;
    /** How thick each ring's line is on screen, in the stage's pixels, where the ground faces the camera. */
    edgeWidth: number;
    haloWidth: number;
    edge: MarkColour;
    halo: MarkColour;
    /** Laid over the ground inside the ring. */
    fill: MarkColour;
    /** Seconds the mark takes to draw in, and to go. */
    drawIn: number;
    fadeOut: number;
}

/** The mark with no stylesheet to say otherwise. */
export const MARK_LOOK: MarkLook = {
    size: 0.14,
    haloSize: 0.245,
    sizeMin: 28,
    sizeMax: 260,
    edgeWidth: 3,
    haloWidth: 1,
    edge: [1, 0.8, 0, 1],
    halo: [1, 1, 1, 0.2],
    fill: [0, 0, 0, 0],
    drawIn: 0.6,
    fadeOut: 0.2,
};

/** The least and most each number may be. */
export const MARK_LIMITS = {
    size: [0.02, 0.6],
    haloSize: [0, 1.2],
    sizeMin: [4, 400],
    sizeMax: [4, 4000],
    edgeWidth: [0.5, 16],
    haloWidth: [0.5, 16],
    drawIn: [0, 5],
    fadeOut: [0, 5],
} as const;

const NUMBER = String.raw`(\d{1,6}(?:\.\d{1,6})?|\.\d{1,6})`;
const SHARE = new RegExp(`^${NUMBER}$`);
const PIXELS = new RegExp(`^${NUMBER}px$`);
const TIME = new RegExp(`^${NUMBER}(ms|s)$`);
// The forms a browser writes a worked-out colour in. A channel is written to six significant digits, so a small one
// has more decimals than a size ever does (0.0313725), and a very small one an exponent (1e-7).
const CHANNEL = String.raw`((?:\d{1,3}(?:\.\d{1,12})?|\.\d{1,12})(?:e-?\d{1,2})?)`;
const RGB = new RegExp(String.raw`^rgba?\((\d{1,3}), (\d{1,3}), (\d{1,3})(?:, ${CHANNEL})?\)$`);
const SRGB = new RegExp(`^color\\(srgb ${CHANNEL} ${CHANNEL} ${CHANNEL}(?: / ${CHANNEL})?\\)$`);
const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

const within = (value: number, [least, most]: readonly [number, number]) => Math.min(most, Math.max(least, value));

/** A colour from the text of one worked out by the browser, or "#rrggbb"; `otherwise` if it is neither. */
export function markColour(text: unknown, otherwise: MarkColour): MarkColour {
    if (typeof text !== "string") return otherwise;
    const value = text.trim();
    const hex = HEX.exec(value);
    if (hex) return [parseInt(hex[1], 16) / 255, parseInt(hex[2], 16) / 255, parseInt(hex[3], 16) / 255, 1];
    const rgb = RGB.exec(value);
    const parts = rgb
        ? [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255, Number(rgb[4] ?? 1)]
        : SRGB.exec(value)
              ?.slice(1)
              .map((part) => Number(part ?? 1));
    if (!parts || parts.length !== 4 || !parts.every((part) => Number.isFinite(part) && part >= 0 && part <= 1)) return otherwise;
    return parts as MarkColour;
}

/** A plain number with the unit it has to have, within its limits; `otherwise` if the text is anything else. */
function markNumber(text: unknown, form: RegExp, limits: readonly [number, number], otherwise: number): number {
    const found = typeof text === "string" ? form.exec(text.trim()) : null;
    if (!found) return otherwise;
    // Times are kept in seconds.
    const value = Number(found[1]) * (found[2] === "ms" ? 0.001 : 1);
    return Number.isFinite(value) ? within(value, limits) : otherwise;
}

/** What the tokens say, as their text: colours already worked out by the browser. Any may be missing. */
export type MarkTokens = Partial<Record<keyof MarkLook, string>>;

/** The mark's look from its tokens' text, each part checked, and the code's own for whatever does not pass. */
export function markLook(tokens: MarkTokens = {}): MarkLook {
    const sizeMin = markNumber(tokens.sizeMin, PIXELS, MARK_LIMITS.sizeMin, MARK_LOOK.sizeMin);
    return {
        size: markNumber(tokens.size, SHARE, MARK_LIMITS.size, MARK_LOOK.size),
        haloSize: markNumber(tokens.haloSize, SHARE, MARK_LIMITS.haloSize, MARK_LOOK.haloSize),
        sizeMin,
        sizeMax: Math.max(sizeMin, markNumber(tokens.sizeMax, PIXELS, MARK_LIMITS.sizeMax, MARK_LOOK.sizeMax)),
        edgeWidth: markNumber(tokens.edgeWidth, PIXELS, MARK_LIMITS.edgeWidth, MARK_LOOK.edgeWidth),
        haloWidth: markNumber(tokens.haloWidth, PIXELS, MARK_LIMITS.haloWidth, MARK_LOOK.haloWidth),
        edge: markColour(tokens.edge, MARK_LOOK.edge),
        halo: markColour(tokens.halo, MARK_LOOK.halo),
        fill: markColour(tokens.fill, MARK_LOOK.fill),
        drawIn: markNumber(tokens.drawIn, TIME, MARK_LIMITS.drawIn, MARK_LOOK.drawIn),
        fadeOut: markNumber(tokens.fadeOut, TIME, MARK_LIMITS.fadeOut, MARK_LOOK.fadeOut),
    };
}

/** The token each part of the look is read from. */
export const MARK_TOKENS: Record<keyof MarkLook, string> = {
    size: "--site-marker-size",
    haloSize: "--site-marker-halo-size",
    sizeMin: "--site-marker-size-min",
    sizeMax: "--site-marker-size-max",
    edgeWidth: "--site-marker-edge-width",
    haloWidth: "--site-marker-halo-width",
    edge: "--site-marker-edge",
    halo: "--site-marker-halo",
    fill: "--site-marker-fill",
    drawIn: "--site-marker-draw-in",
    fadeOut: "--site-marker-fade-out",
};

const COLOURS: (keyof MarkLook)[] = ["edge", "halo", "fill"];

/**
 * The mark's look as the tokens stand where `within` is in the page. A colour token may be written any way a
 * stylesheet can write one, or stand for another token: the browser works it out, on an element put inside
 * `within` for a moment, and what is taken is the colour it then says the element has.
 */
export function readMarkLook(within: HTMLElement): MarkLook {
    const style = getComputedStyle(within);
    const tokens: MarkTokens = {};
    for (const [part, token] of Object.entries(MARK_TOKENS) as [keyof MarkLook, string][]) {
        const text = style.getPropertyValue(token).trim();
        // Without the token there is nothing to work out, and the element would only say the colour it inherits.
        if (!text) continue;
        // Text that is no colour would leave the element with the colour it inherits too: it is taken as it is, and
        // so not at all.
        if (!COLOURS.includes(part) || !globalThis.CSS?.supports?.("color", text)) {
            tokens[part] = text;
            continue;
        }
        const probe = document.createElement("span");
        probe.style.color = `var(${token})`;
        within.appendChild(probe);
        tokens[part] = getComputedStyle(probe).color;
        probe.remove();
    }
    return markLook(tokens);
}
