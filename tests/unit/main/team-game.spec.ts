// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

import { GitError, GitMissingError, type Git, type GitOptions } from "@main/team-game/git";
import { ENGINE_FILE, readStatus, updateTeamGame, validateBranch, validateRepository, type TeamGameDeps } from "@main/team-game/team-game";
import { TEAM_GAME_FOLDER } from "@shared/team-game";

const URL = "https://github.com/example/game.git";

let root: string;
let gamesDir: string;
let gameDir: string;
let calls: { args: string[]; cwd?: string }[];
let tileset: object | undefined;

// Stands in for git: clone and reset write the working tree, credential gives a token.
const fakeGit: Git = async (args: string[], options: GitOptions = {}) => {
    calls.push({ args, cwd: options.cwd });
    const writeTree = (dir: string) => {
        fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
        fs.mkdirSync(path.join(dir, "LuaUI", "Widgets", "tileset_dev"), { recursive: true });
        // Git replaces files rather than writing into them.
        const tracked = path.join(dir, "LuaUI", "Widgets", "tileset_dev", "tracked.lua");
        fs.rmSync(tracked, { force: true });
        fs.writeFileSync(tracked, "from git");
        if (tileset) fs.writeFileSync(path.join(dir, "tileset.json"), JSON.stringify(tileset));
    };
    switch (args[0]) {
        case "clone":
            writeTree(args[args.length - 1]);
            break;
        case "reset":
            writeTree(options.cwd!);
            break;
        case "log":
            return { stdout: "abc1234\0Release 12\n", stderr: "" };
        case "credential":
            return { stdout: "protocol=https\nhost=github.com\nusername=x\npassword=secret-token\n", stderr: "" };
    }

    return { stdout: "", stderr: "" };
};

// Unpacks a release laid out like the game: one texture, and a tracked file it overwrites.
const fakeExtract = vi.fn(async (_archive: string, outDir: string) => {
    const widget = path.join(outDir, "LuaUI", "Widgets", "tileset_dev");
    fs.mkdirSync(widget, { recursive: true });
    fs.writeFileSync(path.join(widget, "texture.dds"), "pixels");
    fs.writeFileSync(path.join(widget, "tracked.lua"), "from release");
});

function fakeGithub() {
    return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const u = String(url);
        if (u.startsWith("https://api.github.com/repos/example/tiles/releases/tags/")) {
            return new Response(JSON.stringify({ assets: [{ name: "tileset-37.7z", url: "https://api.github.com/assets/1" }] }));
        }
        if (u === "https://api.github.com/assets/1") {
            expect(init?.redirect).toBe("manual");
            return new Response(null, { status: 302, headers: { location: "https://storage.example/signed" } });
        }
        if (u === "https://storage.example/signed") {
            expect(init?.headers).toBeUndefined();
            return new Response("archive bytes");
        }
        return new Response(null, { status: 404 });
    });
}

function deps(extra: Partial<TeamGameDeps> = {}): TeamGameDeps {
    return { git: fakeGit, gamesDir, tilesetCache: path.join(root, "tilesets"), extract: fakeExtract, ...extra };
}

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "team-game-"));
    gamesDir = path.join(root, "games");
    gameDir = path.join(gamesDir, TEAM_GAME_FOLDER);
    calls = [];
    tileset = undefined;
    fakeExtract.mockClear();
});

afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
});

describe("validation", () => {
    it("takes https URLs only", () => {
        expect(() => validateRepository(URL)).not.toThrow();
        expect(() => validateRepository("--upload-pack=evil")).toThrow(expect.objectContaining({ reason: "invalid_repository" }));
        expect(() => validateRepository("file:///c/repo")).toThrow(expect.objectContaining({ reason: "invalid_repository" }));
    });

    it("refuses names git would read as options or ranges", () => {
        expect(() => validateBranch("team-release")).not.toThrow();
        expect(() => validateBranch("-c")).toThrow(expect.objectContaining({ reason: "invalid_branch" }));
        expect(() => validateBranch("a..b")).toThrow(expect.objectContaining({ reason: "invalid_branch" }));
    });
});

describe("updateTeamGame", () => {
    it("clones shallow into a partial folder, then names it", async () => {
        const result = await updateTeamGame(URL, "team-release", deps());

        const clone = calls.find((c) => c.args[0] === "clone")!;
        expect(clone.args).toEqual(["clone", "--progress", "--depth", "1", "--single-branch", "--branch", "team-release", "--", URL, `${gameDir}.partial`]);
        expect(fs.existsSync(path.join(gameDir, ".git"))).toBe(true);
        expect(fs.existsSync(`${gameDir}.partial`)).toBe(false);
        expect(result).toEqual({ status: { present: true, commit: { hash: "abc1234", subject: "Release 12" }, tileset: undefined }, tilesetError: undefined });
    });

    it("fetches and resets a game already there", async () => {
        fs.mkdirSync(path.join(gameDir, ".git"), { recursive: true });

        await updateTeamGame(URL, "team-release", deps());

        expect(calls.map((c) => c.args[0])).toEqual(["--version", "remote", "fetch", "reset", "log"]);
        expect(calls.find((c) => c.args[0] === "fetch")).toEqual({ args: ["fetch", "--progress", "--depth", "1", "origin", "team-release"], cwd: gameDir });
        expect(calls.find((c) => c.args[0] === "reset")!.args).toEqual(["reset", "--hard", "FETCH_HEAD"]);
    });

    it("names a missing git", async () => {
        const git: Git = async () => {
            throw new GitMissingError(new Error("ENOENT"));
        };

        await expect(updateTeamGame(URL, "team-release", deps({ git }))).rejects.toMatchObject({ reason: "git_missing" });
    });

    it("reports a git failure", async () => {
        const git: Git = async (args) => {
            if (args[0] === "clone") throw new GitError("git clone exited with 128", 128, "Repository not found");
            return { stdout: "", stderr: "" };
        };

        await expect(updateTeamGame(URL, "team-release", deps({ git }))).rejects.toMatchObject({ reason: "git_failed" });
    });

    it("adds the tileset the game names, downloading it once", async () => {
        tileset = { repository: "example/tiles", release: "tileset-37" };
        const fetchFn = fakeGithub();

        const first = await updateTeamGame(URL, "team-release", deps({ fetchFn: fetchFn as unknown as typeof fetch }));
        const widget = path.join(gameDir, "LuaUI", "Widgets", "tileset_dev");
        expect(first.tilesetError).toBeUndefined();
        expect(first.status.tileset).toBe("tileset-37");
        expect(fs.readFileSync(path.join(widget, "texture.dds"), "utf-8")).toBe("pixels");
        expect(fs.readFileSync(path.join(widget, "tracked.lua"), "utf-8")).toBe("from release");

        await updateTeamGame(URL, "team-release", deps({ fetchFn: fetchFn as unknown as typeof fetch }));
        expect(fakeExtract).toHaveBeenCalledOnce();
        expect(fs.readFileSync(path.join(widget, "tracked.lua"), "utf-8")).toBe("from release");
        // The cached copy survives the reset that rewrote the game's file.
        expect(fs.readFileSync(path.join(root, "tilesets", "tileset-37", "LuaUI", "Widgets", "tileset_dev", "tracked.lua"), "utf-8")).toBe("from release");
    });

    it("copies files the game already has, so editing them leaves the cache alone", async () => {
        tileset = { repository: "example/tiles", release: "tileset-37" };

        await updateTeamGame(URL, "team-release", deps({ fetchFn: fakeGithub() as unknown as typeof fetch }));
        fs.writeFileSync(path.join(gameDir, "LuaUI", "Widgets", "tileset_dev", "tracked.lua"), "edited in place");

        expect(fs.readFileSync(path.join(root, "tilesets", "tileset-37", "LuaUI", "Widgets", "tileset_dev", "tracked.lua"), "utf-8")).toBe("from release");
    });

    it("cleans untracked files when the release changes, not otherwise", async () => {
        tileset = { repository: "example/tiles", release: "tileset-37" };
        const fetchFn = fakeGithub() as unknown as typeof fetch;

        await updateTeamGame(URL, "team-release", deps({ fetchFn }));
        await updateTeamGame(URL, "team-release", deps({ fetchFn }));
        expect(calls.some((c) => c.args[0] === "clean")).toBe(false);

        tileset = undefined;
        fs.rmSync(path.join(gameDir, "tileset.json"));
        await updateTeamGame(URL, "team-release", deps({ fetchFn }));
        expect(calls.filter((c) => c.args[0] === "clean")).toEqual([{ args: ["clean", "-fdx"], cwd: gameDir }]);
    });

    it("still updates when the tileset cannot be had", async () => {
        tileset = { repository: "example/tiles", release: "tileset-99" };
        const fetchFn = fakeGithub();

        const result = await updateTeamGame(URL, "team-release", deps({ fetchFn: fetchFn as unknown as typeof fetch }));

        expect(result.tilesetError).toBe("example/tiles tileset-99 has no tileset-99.7z");
        expect(result.status).toMatchObject({ present: true, tileset: undefined });
    });
});

describe("readStatus", () => {
    it("reports a missing game", async () => {
        expect(await readStatus({ git: fakeGit, gamesDir })).toEqual({ present: false });
    });

    it("reports the engine the game names, and ignores one that is not a version", async () => {
        fs.mkdirSync(path.join(gameDir, ".git"), { recursive: true });
        fs.writeFileSync(path.join(gameDir, ENGINE_FILE), JSON.stringify({ version: "2026.11.08" }));
        expect((await readStatus({ git: fakeGit, gamesDir })).engine).toBe("2026.11.08");

        fs.writeFileSync(path.join(gameDir, ENGINE_FILE), JSON.stringify({ version: "../2026.11.08" }));
        expect((await readStatus({ git: fakeGit, gamesDir })).engine).toBeUndefined();
    });
});
