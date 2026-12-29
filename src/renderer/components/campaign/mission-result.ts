// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// What the results screen shows of how a mission went, beyond victory or defeat: the input it takes when the game
// has more to tell. Nothing fills it today, so the screen draws none of it. Every part is optional and drawn only
// when given. The time is in milliseconds, as a game's length is measured elsewhere in the client.

import type { Objective } from "@renderer/components/ui/UiObjectives.vue";

export interface MissionReward {
    title: string;
    // What earned it.
    text?: string;
}

export interface ShownMissionResult {
    // How long the mission ran, in milliseconds.
    durationMs?: number;
    // The mission's objectives and how each ended.
    objectives?: Objective[];
    rewards?: MissionReward[];
}

/** A length of time as a clock reads it: "08:12", and "1:08:12" from an hour on. None for a time that is not one. */
export function clockOf(durationMs: number): string | undefined {
    if (!Number.isFinite(durationMs) || durationMs < 0) return undefined;
    const whole = Math.floor(durationMs / 1000);
    const two = (n: number) => String(n).padStart(2, "0");
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    return hours > 0 ? `${hours}:${two(minutes)}:${two(whole % 60)}` : `${two(minutes)}:${two(whole % 60)}`;
}
