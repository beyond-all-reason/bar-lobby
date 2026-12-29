// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// How hard a move rushes, for what the interface shows of it.
//
// A trip between planets gathers speed over thousands of times, so its plain speed is next to nothing but for a moment
// in the middle. The square root of it has the same shape with the coming up and the dying down still to be seen.

import type { MoveContext } from "./types";
import { len, sub } from "./vec";

/** How many steps a move is measured in. Between them it is taken as even. */
const STEPS = 80;

/** Slower than this share of its fastest, a move coming to rest no longer looks to be moving. */
const STILL = 0.015;

/** How fast a move goes at a number of seconds into it, 0 to 1 at its fastest. */
export function rushOver({ path, duration }: MoveContext): (seconds: number) => number {
    const speeds = [0];
    let from = path.at(0).pos;
    for (let i = 1; i <= STEPS; i++) {
        const to = path.at((duration * i) / STEPS).pos;
        speeds.push(Math.sqrt(len(sub(to, from))));
        from = to;
    }
    const fastest = Math.max(...speeds);
    let last = STEPS;
    while (last > 0 && speeds[last] <= STILL * fastest) last--;
    return (seconds) => {
        const step = duration > 0 ? (Math.max(0, seconds) / duration) * STEPS : STEPS;
        if (step >= last) return 0;
        const i = Math.floor(step);
        return (speeds[i] + (speeds[i + 1] - speeds[i]) * (step - i)) / fastest;
    };
}
