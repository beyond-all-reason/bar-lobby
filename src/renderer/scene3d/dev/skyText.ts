// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The words of the sky panel, and the order its settings are shown in: the ones that tell the most first. Like the
// other development tools' words they are kept here, not in the client's language files (see text.ts).

import type { SkyKey } from "@renderer/scene3d/sky";

export const SKY_TEXT = {
    title: "Sky",
    intro: "The stars, live. Rest the pointer on a setting's name to read what it does. Nothing is written anywhere: the copy button gives the text to save as sky.json in the pack's planets folder.",
    copy: "Copy sky: the text to save as sky.json",
    copied: "Copied",
    back: "Back to the pack's sky",
    drawn: "{count} stars drawn",
    changed: "changed from the pack's",
    asPack: "as the pack has it",
    seed: "Which sky",
    seedName: "Seed",
    seedHint: "Another whole number is another sky of the same kind: the same settings, the stars in other places.",
    another: "Another sky",
};

export const SKY_GROUPS: readonly { title: string; levers: readonly { key: SkyKey; name: string; hint: string }[] }[] = [
    {
        title: "How many",
        levers: [
            { key: "bright", name: "Bright stars", hint: "How many stars in the whole sky reach full white. More or less of everything: the dust follows." },
            { key: "thinning", name: "Thinning out", hint: "How fast stars thin out as they brighten. Higher: fewer stars that glow, and more dust for each bright one." },
            { key: "dust", name: "Fine dust", hint: "How much of the faint dust between the stars is drawn. 0 leaves only stars you can pick out." },
        ],
    },
    {
        title: "How bright",
        levers: [
            { key: "brightest", name: "Brightest star", hint: "Light of the brightest stars. 1 is full white at one pixel; what is above that becomes glow." },
            { key: "glow", name: "Glow strength", hint: "The share of a star's light that goes into the glow round it. It shows only round the bright ones." },
            { key: "glowWidth", name: "Glow width", hint: "How far that glow spreads, in pixels of a view 1080 high." },
            { key: "faintest", name: "Faintest star", hint: "Light of the faintest star drawn. Lower draws the dust deeper: more of it, and fainter." },
        ],
    },
    {
        title: "How sharp",
        levers: [{ key: "core", name: "Core", hint: "Radius of a star's middle in real pixels. Under a half is a pinpoint; towards 1 it is a soft dot, and steadier in slow moves." }],
    },
    {
        title: "Colour",
        levers: [
            { key: "colour", name: "Of the dust", hint: "How much of its own colour a faint star takes. 0 is white." },
            { key: "colourBright", name: "Of the brightest", hint: "How much of its own colour a bright star takes. It shows in the glow." },
        ],
    },
    {
        title: "Life",
        levers: [
            { key: "twinkle", name: "Twinkle", hint: "The most the brighter stars' light rises and falls, as a share of it. 0 holds every star still." },
            { key: "twinklePace", name: "Twinkle pace", hint: "How many times quicker than usual the rise and fall is. At 1 it takes 3.5 to 9 seconds." },
        ],
    },
    {
        title: "Structure",
        levers: [
            { key: "band", name: "Band share", hint: "The share of the stars that crowd into the band across the sky. 0 spreads them evenly." },
            { key: "bandWidth", name: "Band width", hint: "Half the band's thickness at its thinnest, in degrees." },
            { key: "knots", name: "Knots", hint: "How many places there are where stars gather closely." },
            { key: "bandGlow", name: "Band glow", hint: "A smooth glow along the band, under the stars. Off at 0: in the client it reads as smoke." },
        ],
    },
];
