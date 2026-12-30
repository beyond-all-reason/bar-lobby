// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Codes, so the renderer words them itself.
export type SteamUnavailableReason = "not_steam_edition" | "library_missing" | "no_app_id" | "init_failed" | "shutdown";

// Whether the player has Steam Cloud on: for their whole account, and for this game.
export type SteamCloudStatus = { account: boolean; app: boolean } | { error: string };

export type SteamStatus = {
    sdkVersion: string | undefined;
} & ({ available: true; appId: number; steamId: string; personaName: string; cloud: SteamCloudStatus } | { available: false; reason: SteamUnavailableReason });

// What the debug page may see of a Web API ticket. The ticket itself never leaves the main process.
export type SteamTicketCheck = { length: number; prefix: string };
