// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import * as fs from "fs";
import * as path from "path";
import { GitError, GitMissingError, type Git } from "@main/team-game/git";
import { ensureTileset, overlay, readTilesetRef, renameWithRetry } from "@main/team-game/tileset";
import { TEAM_GAME_FOLDER, type TeamGameFailure, type TeamGameProgress, type TeamGameStatus, type TeamGameUpdate } from "@shared/team-game";

// Records which tileset release was last copied over the game. Untracked, so a reset leaves it.
const TILESET_MARKER = ".tileset";

// Names the engine the game runs on: { "version": "2026.11.08" }.
export const ENGINE_FILE = "engine.json";
const ENGINE_VERSION = /^\d{4}\.\d{2}\.\d{1,2}(?:-rc\d+)?$/;

export class TeamGameError extends Error {
    constructor(
        readonly reason: TeamGameFailure,
        message: string
    ) {
        super(message);
        this.name = "TeamGameError";
    }
}

export type TeamGameDeps = {
    git: Git;
    gamesDir: string;
    tilesetCache: string;
    extract: (archive: string, outDir: string) => Promise<void>;
    fetchFn?: typeof fetch;
    onProgress?: (progress: TeamGameProgress) => void;
};

export function validateRepository(url: string) {
    if (!/^https:\/\/[^\s]+$/.test(url)) throw new TeamGameError("invalid_repository", `Not an https repository URL: ${url}`);
}

export function validateBranch(branch: string) {
    if (!/^[A-Za-z0-9._/-]+$/.test(branch) || branch.startsWith("-") || branch.includes("..")) {
        throw new TeamGameError("invalid_branch", `Not a branch name: ${branch}`);
    }
}

async function exists(p: string) {
    return fs.promises.access(p).then(
        () => true,
        () => false
    );
}

export async function readStatus(deps: Pick<TeamGameDeps, "git" | "gamesDir">): Promise<TeamGameStatus> {
    const dir = path.join(deps.gamesDir, TEAM_GAME_FOLDER);
    if (!(await exists(path.join(dir, ".git")))) return { present: false };

    const tileset = await fs.promises.readFile(path.join(dir, TILESET_MARKER), "utf-8").then(
        (t) => t.trim() || undefined,
        () => undefined
    );
    const engine = await readEngine(dir);
    try {
        const { stdout } = await deps.git(["log", "-1", "--format=%h%x00%s"], { cwd: dir });
        const [hash, subject] = stdout.trim().split("\0");

        return { present: true, commit: { hash, subject: subject ?? "" }, tileset, engine };
    } catch {
        return { present: true, tileset, engine };
    }
}

// An engine.json that is missing or names no usable version is ignored.
async function readEngine(dir: string): Promise<string | undefined> {
    try {
        const { version } = JSON.parse(await fs.promises.readFile(path.join(dir, ENGINE_FILE), "utf-8"));
        return typeof version === "string" && ENGINE_VERSION.test(version) ? version : undefined;
    } catch {
        return undefined;
    }
}

// A shallow clone the first time, then fetch and a hard reset: local edits in the folder are dropped.
export async function updateTeamGame(url: string, branch: string, deps: TeamGameDeps): Promise<TeamGameUpdate> {
    validateRepository(url);
    validateBranch(branch);
    const { git, onProgress } = deps;
    const dir = path.join(deps.gamesDir, TEAM_GAME_FOLDER);

    try {
        await git(["--version"]);
        if (await exists(path.join(dir, ".git"))) {
            onProgress?.({ step: "fetch" });
            await git(["remote", "set-url", "origin", url], { cwd: dir });
            await git(["fetch", "--progress", "--depth", "1", "origin", branch], { cwd: dir, onLine: (line) => onProgress?.({ step: "fetch", line }) });
            onProgress?.({ step: "reset" });
            await git(["reset", "--hard", "FETCH_HEAD"], { cwd: dir });
        } else {
            // Cloned beside the games, named so the scan skips it until it is complete.
            const partial = `${dir}.partial`;
            await fs.promises.mkdir(deps.gamesDir, { recursive: true });
            await fs.promises.rm(partial, { recursive: true, force: true });
            onProgress?.({ step: "clone" });
            await git(["clone", "--progress", "--depth", "1", "--single-branch", "--branch", branch, "--", url, partial], {
                onLine: (line) => onProgress?.({ step: "clone", line }),
            });
            await fs.promises.rm(dir, { recursive: true, force: true });
            await renameWithRetry(partial, dir);
        }
    } catch (err) {
        if (err instanceof GitMissingError) throw new TeamGameError("git_missing", err.message);
        if (err instanceof GitError) throw new TeamGameError("git_failed", err.message);
        throw err;
    }

    const tilesetError = await addTileset(dir, deps);

    return { status: await readStatus(deps), tilesetError };
}

async function addTileset(dir: string, deps: TeamGameDeps): Promise<string | undefined> {
    const marker = path.join(dir, TILESET_MARKER);
    try {
        const ref = await readTilesetRef(dir);
        const previous = await fs.promises.readFile(marker, "utf-8").then(
            (t) => t.trim(),
            () => undefined
        );
        // A reset keeps untracked files, so the old release's textures go before another's arrive.
        if (previous !== undefined && previous !== ref?.release) {
            await deps.git(["clean", "-fdx"], { cwd: dir });
        }
        if (!ref) return undefined;
        deps.onProgress?.({ step: "tileset", line: ref.release });
        const source = await ensureTileset(deps.tilesetCache, ref, deps);
        // Every time: a reset puts back the tracked files the release overwrites.
        await overlay(source, dir);
        await fs.promises.writeFile(marker, ref.release);

        return undefined;
    } catch (err) {
        await fs.promises.rm(marker, { force: true });

        return err instanceof Error ? err.message : String(err);
    }
}
