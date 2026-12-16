// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { paths, git, fetch, extract7z } = vi.hoisted(() => ({
    paths: { games: "", cache: "" },
    git: vi.fn(),
    fetch: vi.fn(),
    extract7z: vi.fn(),
}));

vi.mock("@main/config/app", () => ({
    getGamePaths: () => [paths.games],
    get TEAM_TILESET_CACHE_PATH() {
        return paths.cache;
    },
}));
vi.mock("@main/team-game/git", async (importOriginal) => ({ ...(await importOriginal<typeof import("@main/team-game/git")>()), git }));
vi.mock("electron", () => ({ net: { fetch } }));
vi.mock("@main/utils/extract-7z", () => ({ extract7z }));
vi.mock("@main/utils/disk-space", () => ({ assertFreeSpace: vi.fn() }));

import { GitError, GitMissingError } from "@main/team-game/git";
import { readEngine, readStatus, updateTeamGame, validateBranch, validateRepository } from "@main/team-game/team-game";
import { TEAM_GAME_FOLDER } from "@shared/team-game";

const URL = "https://github.com/example/game.git";
const TRACKED = ["tileset.json", path.join("LuaUI", "Widgets", "tileset_dev", "tracked.lua")];

let root: string;
let gameDir: string;
let tileset: object | undefined;
const noProgress = () => {};
const read = (...parts: string[]) => fs.readFileSync(path.join(gameDir, ...parts), "utf-8");

// Stands in for git on a real folder: clone and reset write the tracked files, clean removes the rest.
function fakeGit(args: string[], options: { cwd?: string } = {}) {
    const writeTree = (dir: string) => {
        fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
        fs.mkdirSync(path.join(dir, "LuaUI", "Widgets", "tileset_dev"), { recursive: true });
        fs.writeFileSync(path.join(dir, TRACKED[1]), "from git");
        if (tileset) fs.writeFileSync(path.join(dir, TRACKED[0]), JSON.stringify(tileset));
    };
    switch (args[0]) {
        case "clone":
            writeTree(args[args.length - 1]);
            break;
        case "reset":
            writeTree(options.cwd!);
            break;
        case "clean":
            for (const file of fs.readdirSync(options.cwd!, { recursive: true, withFileTypes: true })) {
                const rel = path.relative(options.cwd!, path.join(file.parentPath, file.name));
                if (file.isFile() && !rel.startsWith(".git") && !TRACKED.includes(rel)) fs.rmSync(path.join(file.parentPath, file.name));
            }
            break;
        case "log":
            return Promise.resolve("abc1234\0Release 12\n");
        case "credential":
            return Promise.resolve("protocol=https\nhost=github.com\nusername=x\npassword=secret-token\n");
    }

    return Promise.resolve("");
}

// A release holds one texture named after it, and a tracked file it overwrites.
async function fakeExtract(archive: string, outDir: string) {
    const release = path.basename(archive, ".7z").split("_").pop();
    const widget = path.join(outDir, "LuaUI", "Widgets", "tileset_dev");
    fs.mkdirSync(widget, { recursive: true });
    fs.writeFileSync(path.join(widget, `${release}.dds`), "pixels");
    fs.writeFileSync(path.join(widget, "tracked.lua"), "from release");
}

// GitHub's release API; the asset URL answers with the archive once net.fetch has followed its redirect.
async function fakeGithub(url: string) {
    const tag = /\/releases\/tags\/(.+)$/.exec(url)?.[1];
    if (tag) return new Response(JSON.stringify({ assets: tag === "missing" ? [] : [{ name: `${tag}.7z`, url: `https://api.github.com/assets/${tag}`, size: 10 }] }));
    if (url.startsWith("https://api.github.com/assets/")) return new Response("archive bytes");

    return new Response(null, { status: 404 });
}

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "team-game-"));
    paths.games = path.join(root, "games");
    paths.cache = path.join(root, "tilesets");
    gameDir = path.join(paths.games, TEAM_GAME_FOLDER);
    tileset = undefined;
    git.mockReset().mockImplementation(fakeGit);
    fetch.mockReset().mockImplementation(fakeGithub);
    extract7z.mockReset().mockImplementation(fakeExtract);
});

afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
});

describe("validation", () => {
    it("takes https URLs without a sign-in in them", () => {
        expect(() => validateRepository(URL)).not.toThrow();
        for (const url of ["--upload-pack=evil", "file:///c/repo", "https://user:token@github.com/example/game.git"]) {
            expect(() => validateRepository(url)).toThrow(expect.objectContaining({ reason: "invalid_repository" }));
        }
    });

    it("refuses branch names git would read as options or ranges", () => {
        expect(() => validateBranch("team-release")).not.toThrow();
        expect(() => validateBranch("-c")).toThrow(expect.objectContaining({ reason: "invalid_branch" }));
        expect(() => validateBranch("a..b")).toThrow(expect.objectContaining({ reason: "invalid_branch" }));
    });
});

describe("updateTeamGame", () => {
    it("clones shallow into a partial folder, then names it", async () => {
        const result = await updateTeamGame(URL, "team-release", noProgress);

        expect(git).toHaveBeenCalledWith(["clone", "--progress", "--depth", "1", "--single-branch", "--branch", "team-release", "--", URL, `${gameDir}.partial`], expect.anything());
        expect(fs.existsSync(`${gameDir}.partial`)).toBe(false);
        expect(result).toEqual({ status: { present: true, commit: { hash: "abc1234", subject: "Release 12" } }, tilesetError: undefined });
    });

    it("fetches, resets and cleans a game already there", async () => {
        fs.mkdirSync(path.join(gameDir, ".git"), { recursive: true });

        await updateTeamGame(URL, "team-release", noProgress);

        expect(git.mock.calls.map(([args]) => args.join(" "))).toEqual([
            `remote set-url origin ${URL}`,
            "fetch --progress --depth 1 origin team-release",
            "reset --hard FETCH_HEAD",
            "clean -fdx",
            "log -1 --format=%h%x00%s",
        ]);
    });

    it("words a missing or failing git as its own reason", async () => {
        git.mockRejectedValueOnce(new GitMissingError("git not found"));
        await expect(updateTeamGame(URL, "team-release", noProgress)).rejects.toMatchObject({ reason: "git_missing" });

        git.mockRejectedValueOnce(new GitError("git clone exited with 128: Repository not found"));
        await expect(updateTeamGame(URL, "team-release", noProgress)).rejects.toMatchObject({ reason: "git_failed" });
    });

    it("tries a broken transfer again, up to three times, but not a refused one", async () => {
        const broken = () => new GitError("git clone exited with 128: fatal: fetch-pack: invalid index-pack output");
        git.mockRejectedValueOnce(broken()).mockRejectedValueOnce(broken());
        const lines: (string | undefined)[] = [];
        await updateTeamGame(URL, "team-release", (progress) => lines.push(progress.line));
        expect(git.mock.calls.filter(([args]) => args[0] === "clone")).toHaveLength(3);
        expect(lines).toContain("attempt 3 of 3");
        expect(fs.existsSync(gameDir)).toBe(true);

        fs.rmSync(gameDir, { recursive: true, force: true });
        git.mockClear().mockRejectedValueOnce(broken()).mockRejectedValueOnce(broken()).mockRejectedValueOnce(broken());
        await expect(updateTeamGame(URL, "team-release", noProgress)).rejects.toMatchObject({ reason: "git_failed" });

        git.mockClear().mockRejectedValueOnce(new GitError("git clone exited with 128: fatal: repository not found"));
        await expect(updateTeamGame(URL, "team-release", noProgress)).rejects.toMatchObject({ reason: "git_failed" });
        expect(git).toHaveBeenCalledOnce();
    });

    it("sends a retry at once, and git's last line when the transfer ends", async () => {
        let clones = 0;
        git.mockImplementation((args: string[], options: { cwd?: string; onLine?: (line: string) => void } = {}) => {
            if (args[0] === "clone") {
                options.onLine?.("Receiving objects: 10%");
                options.onLine?.("Receiving objects: 47%");
                if (++clones === 1) return Promise.reject(new GitError("git clone exited with 128: fatal: early EOF"));
                options.onLine?.("Receiving objects: 100%");
            }
            return fakeGit(args, options);
        });
        const lines: string[] = [];

        await updateTeamGame(URL, "team-release", (progress) => progress.line && lines.push(progress.line));

        expect(lines).toEqual(["attempt 2 of 3", "Receiving objects: 100%"]);
    });

    it("adds the tileset the game names, downloading it once", async () => {
        tileset = { repository: "example/tiles", release: "tileset-37" };

        expect((await updateTeamGame(URL, "team-release", noProgress)).tilesetError).toBeUndefined();
        await updateTeamGame(URL, "team-release", noProgress);

        expect(extract7z).toHaveBeenCalledOnce();
        expect(read("LuaUI", "Widgets", "tileset_dev", "tileset-37.dds")).toBe("pixels");
        expect(read(TRACKED[1])).toBe("from release");
    });

    it("swaps one release's textures for another's", async () => {
        tileset = { repository: "example/tiles", release: "tileset-37" };
        await updateTeamGame(URL, "team-release", noProgress);

        tileset = { repository: "example/tiles", release: "tileset-38" };
        await updateTeamGame(URL, "team-release", noProgress);

        const widget = path.join(gameDir, "LuaUI", "Widgets", "tileset_dev");
        expect(fs.existsSync(path.join(widget, "tileset-37.dds"))).toBe(false);
        expect(fs.existsSync(path.join(widget, "tileset-38.dds"))).toBe(true);
        expect(fs.readdirSync(paths.cache)).toEqual(["example_tiles_tileset-38"]);
    });

    it("refuses a second update while one runs", async () => {
        const first = updateTeamGame(URL, "team-release", noProgress);
        await expect(updateTeamGame(URL, "team-release", noProgress)).rejects.toMatchObject({ reason: "busy" });
        await first;
    });

    it("still updates when the tileset cannot be had", async () => {
        tileset = { repository: "example/tiles", release: "missing" };

        const result = await updateTeamGame(URL, "team-release", noProgress);

        expect(result.tilesetError).toBe("example/tiles missing has no missing.7z");
        expect(result.status.present).toBe(true);
    });

    it("puts the last release back when the new one cannot be had", async () => {
        tileset = { repository: "example/tiles", release: "tileset-37" };
        await updateTeamGame(URL, "team-release", noProgress);

        tileset = { repository: "example/tiles", release: "missing" };
        const result = await updateTeamGame(URL, "team-release", noProgress);

        expect(result.tilesetError).toBe("example/tiles missing has no missing.7z; tileset-37 was put back instead");
        expect(read("LuaUI", "Widgets", "tileset_dev", "tileset-37.dds")).toBe("pixels");
    });

    it("keeps a game already there when the clone cannot take its place", async () => {
        fs.mkdirSync(gameDir, { recursive: true });
        fs.writeFileSync(path.join(gameDir, "hand-copied.lua"), "kept");
        const rename = fs.promises.rename;
        const spy = vi.spyOn(fs.promises, "rename").mockImplementation(async (from, to) => {
            if (String(from).endsWith(".partial")) throw Object.assign(new Error("cannot move"), { code: "EXDEV" });
            return rename(from, to);
        });
        try {
            await expect(updateTeamGame(URL, "team-release", noProgress)).rejects.toThrow("cannot move");
        } finally {
            spy.mockRestore();
        }

        expect(read("hand-copied.lua")).toBe("kept");
        expect(fs.existsSync(`${gameDir}.old`)).toBe(false);
    });
});

describe("readStatus and readEngine", () => {
    it("reports a missing game", async () => {
        expect(await readStatus()).toEqual({ present: false });
    });

    it("reads the engine the game names, and ignores one that is not a version", async () => {
        fs.mkdirSync(gameDir, { recursive: true });
        expect(await readEngine()).toBeUndefined();

        fs.writeFileSync(path.join(gameDir, "engine.json"), JSON.stringify({ version: "2026.11.08" }));
        expect(await readEngine()).toBe("2026.11.08");

        fs.writeFileSync(path.join(gameDir, "engine.json"), JSON.stringify({ version: "../2026.11.08" }));
        expect(await readEngine()).toBeUndefined();
    });
});
