// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The folder the team game is cloned into, under the writable games dir. Its name is the game version.
export const TEAM_GAME_FOLDER = "BAR-team.sdd";

// The campaign team's game, used while the repository setting is empty.
export const DEFAULT_TEAM_GAME_REPOSITORY = "https://github.com/beyond-all-reason/Beyond-All-Reason-Private";

export type TeamGameStatus = { present: boolean; commit?: { hash: string; subject: string } };

export type TeamGameStep = "clone" | "fetch" | "reset" | "tileset" | "rescan";

export type TeamGameProgress = { step: TeamGameStep; line?: string };

export type TeamGameUpdate = { status: TeamGameStatus; tilesetError?: string };

export type TeamGameFailure = "dev_mode_only" | "busy" | "game_running" | "invalid_repository" | "invalid_branch" | "git_missing" | "git_failed" | "update_failed" | "not_installed" | "launch_failed";

// The map editor opens the terraform brush; the mission editor opens on top of it.
export type TeamGameEditor = "map" | "mission";
