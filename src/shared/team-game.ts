// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The folder the team game is cloned into, under the writable games dir. Its name is the game version.
export const TEAM_GAME_FOLDER = "BAR-team.sdd";

export type TeamGameCommit = { hash: string; subject: string };

export type TeamGameStatus = {
    present: boolean;
    commit?: TeamGameCommit;
    // The tileset release last copied over the game, if any.
    tileset?: string;
    // The engine the game names in its engine.json, if any.
    engine?: string;
};

export type TeamGameStep = "clone" | "fetch" | "reset" | "tileset" | "rescan";

export type TeamGameProgress = { step: TeamGameStep; line?: string };

// The game still runs without its tileset textures, so a tileset failure is reported, not fatal.
export type TeamGameUpdate = { status: TeamGameStatus; tilesetError?: string };

// Reasons an update fails, as codes the renderer words.
export type TeamGameFailure = "dev_mode_only" | "busy" | "game_running" | "invalid_repository" | "invalid_branch" | "git_missing" | "git_failed" | "update_failed";
