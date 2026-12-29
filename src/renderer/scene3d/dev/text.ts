// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The words of the scene's development tools. They are kept here with the tools, not in the client's language files:
// the tools are for developers and are not translated, and they come and go with this folder, so the language files
// never have to know of them. `{name}` in a line is filled in from what is passed with it.

const TEXT = {
    camera: {
        title: "Scene camera",
        noScene: "The scene is not running.",
        style: "Style",
        sections: {
            movement: "Movement",
            ftl: "Faster-than-light",
            lens: "Lens",
            shake: "Shake",
            streaks: "Streaks",
            wisps: "Wisps",
            distortion: "Distortion",
            mosaic: "Mosaic",
            vignette: "Vignette",
        },
        replayOnChange: "Auto-replay",
        replayOnChangeHint: "With no move playing, play the last move again whenever a setting changes.",
        replay: "Replay",
        replayHint: "Play the last move again.",
        copy: "Copy style",
        copied: "Copied",
        restore: "Back to the pack's",
        restoreHint: "Put every style, and every planet's clouds and look, back as the pack has them.",
        planet: "Planet",
        clouds: "Clouds",
        cloudDetail: "Cloud detail",
        cloudHeight: "Cloud height (radius/1000)",
        parallax: "Parallax",
        parallaxHint: "Parallax (radius/1000) | How far the camera moves as the pointer goes from the middle of the window to its edge, on the landing view at rest. 0 is none.",
        look: "Look of {planet}",
        copyLook: "Copy look",
        lookGoes: "Its keys go at the top level of the planet's planet.json.",
        lookGroups: {
            ground: "Ground",
            sky: "Sky colour",
            air: "Air",
            absorb: "Absorber in the air",
            airglow: "Airglow",
        },
        dials: {
            terrainHeight:
                "Terrain height | The share of the renderer's own terrain height that is drawn, for the whole planet and its hero region alike. Lower is flatter ground, seen from further off. The cloud layer comes down with it.",
            regionHeightScale: "Hero region height | How many times as tall the ground of the hero region's mesh stands. 1 is the planet's own scale. The cloud layer stays clear of it.",
            skyHue: "Hue | The colour of the planet's sky, as degrees round the colour wheel: what its air scatters most. The low sun and the day-night edge take the opposite colour, which is what is left of sunlight that has come a long way through this air.",
            skyPurity:
                "Purity | How much the air favours that colour. 0 scatters every colour alike, a white sky with no sunset colours; towards 1 the sky is deeper in colour and the sunset stronger.",
            airSunset:
                "Sunset | How strongly sunlight is dimmed and coloured by the air it crosses on its way in. 1 is what the sums give; 0 leaves a low sun's light white; more makes more of the sunset.",
            airAmount:
                "Amount | How much air the planet has, haze and all. 1 is a thin line along the planet's edge; from about 8 the horizon is pale, with the sky's colour above it and the ground fading into it. 0 is none.",
            airHaze: "Haze | How much haze there is for that much air: it scatters every colour alike and mostly forwards, so it whitens the horizon and glares towards the sun.",
            airDepth: "Depth (radius/1000) | How deep the air is. Its light fades out into space over this height, so more is a wider band round the planet.",
            absorbAmount:
                "Amount | Something mixed through the air that takes light out of long beams, as ozone does. It hardly shows looking down, and colours the horizon, the planet's edge and the low sun's light towards what it lets through. At 1 it takes as much as the air scatters. 0 is none.",
            absorbHue: "Lets through: hue | The colour the absorber lets through, as degrees round the colour wheel. It takes the rest.",
            absorbPurity: "Lets through: purity | How much it favours that colour. 0 takes every colour alike, which only dims; towards 1 it takes all but that colour.",
            airglowStrength:
                "Strength | A thin layer high in the air that gives off its own light. Too faint to see looked down through; a fine bright line where it is looked along, off the planet's edge, and the only light on the night side's edge. 0 is none.",
            airglowHue: "Hue | The colour of the airglow's light, as degrees round the colour wheel.",
            airglowPurity: "Purity | How pure that colour is. 0 is white light.",
            airglowHeight: "Height (radius/1000) | How high the middle of the layer stands over the ground.",
            airglowThickness: "Thickness (radius/1000) | How thick the layer is: a thinner one is a finer line.",
            airglowDay: "By day | How much of its strength it has where the layer is in sunlight. 1 is the same all round; 0 is the night side only.",
            airGlow: "Glow | How many times brighter the air's light is drawn than the sums give.",
        },
        charts: "Charts",
        easingKey: "Bright: how much is done. Faint: how fast it is going.",
    },
    charts: {
        noMove: "No move to show yet. Move the camera to another shot, site or planet first.",
        route: "{from} → {to}",
        kinds: {
            view: "view",
            site: "site",
            travel: "travel",
        },
        facts: "({kind}) · {seconds}s · {distance} units",
        factsReaimed: "({kind}, re-aimed in flight) · {seconds}s · {distance} units",
        closest: "closest {clearance} radii above {body}",
        peak: "peak {value}",
        peakSpeed: "peak {value} u/s",
        peakTurn: "peak {value}°/s",
        titles: {
            turning: "Turning and rolling, degrees per second, against faster-than-light",
            screen: "Planets on screen: how fast they slide and grow",
            view: "On the way in: how far the destination is from the centre of the view",
            distance: "Distance from each planet, radii (log scale)",
            speed: "Speed, units per second (log scale)",
            push: "Push on the camera, units per second² (log scale)",
            arrival: "Arrival: share of each channel's change",
            effects: "Lens and effects",
        },
        series: {
            turn: "turn",
            roll: "roll",
            ftl: "faster-than-light",
            slide: "slide, screens/s",
            growth: "growth, doublings/s",
            targetOff: "target off centre, degrees",
            from: "from {body}",
            to: "to {body}",
            speed: "speed",
            push: "speeding up / braking",
            sideways: "sideways",
            x: "x",
            y: "y",
            z: "z",
            turning: "turning",
            fov: "fov",
            hero: "hero",
            fovChange: "fov change",
            shake: "shake ×20",
            ftlTimes: "faster-than-light ×3",
        },
        plot: {
            above: "Near {body}, from above",
            side: "Near {body}, from the side",
            path: "path",
            looking: "looking",
        },
    },
};

// Leaf paths only, so a heading like "charts.titles" is not accepted as a key.
type LeafPaths<T> = {
    [K in keyof T & string]: T[K] extends Record<string, unknown> ? `${K}.${LeafPaths<T[K]>}` : K;
}[keyof T & string];

/** Every line the tools have, by its path. */
export type SceneDevTextKey = LeafPaths<typeof TEXT>;

/** The line of this key, with its named gaps filled in. */
export function say(key: SceneDevTextKey, named: Record<string, string | number> = {}): string {
    const line = key.split(".").reduce<unknown>((at, part) => (at as Record<string, unknown>)[part], TEXT) as string;
    return line.replace(/\{(\w+)\}/g, (gap, name: string) => (name in named ? String(named[name]) : gap));
}
