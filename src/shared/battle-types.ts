// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

export const RAPTORS_AI = "RaptorsAI";
export const SCAVENGERS_AI = "ScavengersAI";
export const BARB_AI = "BARb";

// BARb's engine AIOptions lists only its testing profile; the playable profiles ship as game-side config.
export const BARB_PROFILES = ["hard_aggressive", "hard", "medium", "easy"] as const;

export enum Faction {
    Armada = "Armada",
    Cortex = "Cortex",
    Legion = "Legion",
    Raptors = "Raptors",
    Scavengers = "Scavengers",
}
