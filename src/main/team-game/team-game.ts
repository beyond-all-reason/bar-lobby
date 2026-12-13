// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";
import path from "path";
import { Type } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import { getGamePaths, TEAM_TILESET_CACHE_PATH } from "@main/config/app";
import { versionPattern } from "@main/content/engine/engine-version-order";
import { git, GitError, GitMissingError } from "@main/team-game/git";
import { ensureTileset, readTilesetRef } from "@main/team-game/tileset";
import { fileExists, renameWithRetry } from "@main/utils/file";
import { TEAM_GAME_FOLDER, type TeamGameFailure, type TeamGameProgress, type TeamGameStatus, type TeamGameUpdate } from "@shared/team-game";

// engine.json names the engine the game runs on.
const EngineRef = Type.Object({ version: Type.String({ pattern: versionPattern.source }) });

export class TeamGameError extends Error {
    constructor(
        readonly reason: TeamGameFailure,
        message: string
    ) {
        super(message);
    }
}

const gameDir = () => path.join(getGamePaths()[0], TEAM_GAME_FOLDER);

let updating = false;

// The game's files are half replaced while this is true, so it must not be launched.
export const isTeamGameUpdating = () => updating;

// https only, and no sign-in inside the URL, which would be saved in the settings.
export function validateRepository(url: string) {
    if (!/^https:\/\/[^/\s@]+\/\S+$/.test(url)) throw new TeamGameError("invalid_repository", `Not an https repository URL: ${url}`);
}

export function validateBranch(branch: string) {
    if (!/^[\w./-]+$/.test(branch) || branch.startsWith("-") || branch.includes("..")) {
        throw new TeamGameError("invalid_branch", `Not a branch name: ${branch}`);
    }
}

export async function readStatus(): Promise<TeamGameStatus> {
    const dir = gameDir();
    if (!(await fileExists(path.join(dir, ".git")))) return { present: false };
    const stdout = await git(["log", "-1", "--format=%h%x00%s"], { cwd: dir }).catch(() => undefined);
    if (stdout === undefined) return { present: true };
    const [hash, subject = ""] = stdout.trim().split("\0");

    return { present: true, commit: { hash, subject } };
}

// A missing or broken engine.json leaves the engine to the caller.
export async function readEngine(): Promise<string | undefined> {
    const ref: unknown = await fs.promises
        .readFile(path.join(gameDir(), "engine.json"), "utf-8")
        .then(JSON.parse)
        .catch(() => undefined);

    return Value.Check(EngineRef, ref) ? ref.version : undefined;
}

// A large transfer can break off partway, which git reports as a bad pack; it is tried again.
const TRANSFER_ATTEMPTS = 3;
const isBrokenTransfer = (err: unknown) => err instanceof GitError && /index-pack|early EOF|RPC failed|unexpected disconnect|curl \d+/i.test(err.message);

async function transfer(run: () => Promise<unknown>, onRetry: (attempt: number) => void | Promise<void>) {
    for (let attempt = 1; ; attempt++) {
        try {
            return await run();
        } catch (err) {
            if (attempt >= TRANSFER_ATTEMPTS || !isBrokenTransfer(err)) throw err;
            await onRetry(attempt + 1);
        }
    }
}

// A shallow clone the first time, then fetch and a hard reset: local edits in the folder are dropped.
export async function updateTeamGame(url: string, branch: string, onProgress: (progress: TeamGameProgress) => void): Promise<TeamGameUpdate> {
    if (updating) throw new TeamGameError("busy", "An update is already running");
    validateRepository(url);
    validateBranch(branch);
    updating = true;
    try {
        return await update(url, branch, onProgress);
    } finally {
        updating = false;
    }
}

async function update(url: string, branch: string, onProgress: (progress: TeamGameProgress) => void): Promise<TeamGameUpdate> {
    const dir = gameDir();
    try {
        if (await fileExists(path.join(dir, ".git"))) {
            onProgress({ step: "fetch" });
            await git(["remote", "set-url", "origin", url], { cwd: dir });
            await transfer(
                () => git(["fetch", "--progress", "--depth", "1", "origin", branch], { cwd: dir, onLine: (line) => onProgress({ step: "fetch", line }) }),
                (attempt) => onProgress({ step: "fetch", line: `attempt ${attempt} of ${TRANSFER_ATTEMPTS}` })
            );
            onProgress({ step: "reset" });
            await git(["reset", "--hard", "FETCH_HEAD"], { cwd: dir });
            // Untracked files are the last tileset's; the current one is copied back below.
            await git(["clean", "-fdx"], { cwd: dir });
        } else {
            // Named so the game scan skips it until it is complete.
            const partial = `${dir}.partial`;
            await fs.promises.rm(partial, { recursive: true, force: true });
            await fs.promises.mkdir(path.dirname(dir), { recursive: true });
            onProgress({ step: "clone" });
            await transfer(
                () => git(["clone", "--progress", "--depth", "1", "--single-branch", "--branch", branch, "--", url, partial], { onLine: (line) => onProgress({ step: "clone", line }) }),
                async (attempt) => {
                    onProgress({ step: "clone", line: `attempt ${attempt} of ${TRANSFER_ATTEMPTS}` });
                    await fs.promises.rm(partial, { recursive: true, force: true });
                }
            );
            await fs.promises.rm(dir, { recursive: true, force: true });
            await renameWithRetry(partial, dir);
        }
    } catch (err) {
        if (err instanceof GitMissingError) throw new TeamGameError("git_missing", err.message);
        if (err instanceof GitError) throw new TeamGameError("git_failed", err.message);
        throw err;
    }

    return { status: await readStatus(), tilesetError: await addTileset(dir, onProgress) };
}

// The game runs without its tileset textures, so a failure here is reported, not thrown.
async function addTileset(dir: string, onProgress: (progress: TeamGameProgress) => void): Promise<string | undefined> {
    try {
        const ref = await readTilesetRef(dir);
        if (!ref) return undefined;
        onProgress({ step: "tileset", line: ref.release });
        await fs.promises.cp(await ensureTileset(TEAM_TILESET_CACHE_PATH, ref), dir, { recursive: true });

        return undefined;
    } catch (err) {
        return err instanceof Error ? err.message : String(err);
    }
}
