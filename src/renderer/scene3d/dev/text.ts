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
        replayOnChange: "Replay when a setting changes",
        replay: "Play last move again",
        copy: "Copy style",
        copied: "Copied",
        restore: "Back to the pack's",
        planet: "Planet",
        clouds: "Clouds",
        cloudDetail: "Cloud detail",
        cloudHeight: "Cloud height (thousandths of radius)",
        region: "Hero region",
        groundHeight: "Ground height (times as tall)",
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
