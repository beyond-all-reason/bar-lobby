// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import * as fs from "fs";
import * as path from "path";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import type { ReadableStream as WebReadableStream } from "stream/web";
import type { Git } from "@main/team-game/git";

// Names the tileset release whose textures the game needs, which are kept out of git.
export const TILESET_FILE = "tileset.json";

export type TilesetRef = { repository: string; release: string };

const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const RELEASE = /^[A-Za-z0-9_.-]+$/;

export async function readTilesetRef(gameDir: string): Promise<TilesetRef | undefined> {
    let text: string;
    try {
        text = await fs.promises.readFile(path.join(gameDir, TILESET_FILE), "utf-8");
    } catch {
        return undefined;
    }
    const { repository, release } = JSON.parse(text) as Partial<TilesetRef>;
    if (typeof repository !== "string" || !REPOSITORY.test(repository) || typeof release !== "string" || !RELEASE.test(release) || release.startsWith(".")) {
        throw new Error(`${TILESET_FILE} needs "repository": "owner/name" and "release": "<tag>"`);
    }

    return { repository, release };
}

// The GitHub sign-in git already holds.
export async function githubToken(git: Git): Promise<string> {
    const { stdout } = await git(["credential", "fill"], { input: "protocol=https\nhost=github.com\n\n" });
    const line = stdout.split(/\r?\n/).find((l) => l.startsWith("password="));
    if (!line) throw new Error("git has no GitHub sign-in");

    return line.slice("password=".length);
}

export async function downloadReleaseAsset(token: string, ref: TilesetRef, assetName: string, target: string, fetchFn: typeof fetch = fetch) {
    const auth = { Authorization: `Bearer ${token}`, "User-Agent": "bar-lobby" };
    const releaseRes = await fetchFn(`https://api.github.com/repos/${ref.repository}/releases/tags/${ref.release}`, { headers: { ...auth, Accept: "application/vnd.github+json" } });
    if (!releaseRes.ok) throw new Error(`GitHub refused ${ref.repository} ${ref.release} (${releaseRes.status})`);
    const release = (await releaseRes.json()) as { assets?: { name: string; url: string }[] };
    const asset = release.assets?.find((a) => a.name === assetName);
    if (!asset) throw new Error(`${ref.repository} ${ref.release} has no ${assetName}`);

    // The asset answers with a redirect to signed storage, which refuses a second Authorization header.
    let res = await fetchFn(asset.url, { headers: { ...auth, Accept: "application/octet-stream" }, redirect: "manual" });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
        res = await fetchFn(location);
    }
    if (!res.ok || !res.body) throw new Error(`Downloading ${assetName} failed (${res.status})`);
    await pipeline(Readable.fromWeb(res.body as WebReadableStream), fs.createWriteStream(target));
}

export async function hasTilesetWidget(dir: string) {
    try {
        for (const entry of await fs.promises.readdir(dir, { withFileTypes: true })) {
            if (entry.isDirectory() && (await isDir(path.join(dir, entry.name, "Widgets", "tileset_dev")))) return true;
        }
    } catch {
        return false;
    }

    return false;
}

async function isDir(p: string) {
    return fs.promises.stat(p).then(
        (s) => s.isDirectory(),
        () => false
    );
}

export type TilesetDeps = {
    git: Git;
    extract: (archive: string, outDir: string) => Promise<void>;
    fetchFn?: typeof fetch;
};

// The release unpacked once per tag into the cache, laid out like the game.
export async function ensureTileset(cacheRoot: string, ref: TilesetRef, deps: TilesetDeps): Promise<string> {
    const cache = path.join(cacheRoot, ref.release);
    if (await hasTilesetWidget(cache)) return cache;

    const partial = `${cache}.partial`;
    const archive = `${cache}.7z.partial`;
    await fs.promises.rm(partial, { recursive: true, force: true });
    await fs.promises.mkdir(cacheRoot, { recursive: true });
    try {
        await downloadReleaseAsset(await githubToken(deps.git), ref, `${ref.release}.7z`, archive, deps.fetchFn);
        await deps.extract(archive, partial);
    } finally {
        await fs.promises.rm(archive, { force: true });
    }
    if (!(await hasTilesetWidget(partial))) {
        await fs.promises.rm(partial, { recursive: true, force: true });
        throw new Error(`${ref.release} unpacked without Widgets/tileset_dev`);
    }
    await fs.promises.rm(cache, { recursive: true, force: true });
    await renameWithRetry(partial, cache);

    return cache;
}

// On Windows a fresh folder is often held for a moment by antivirus or the indexer.
export async function renameWithRetry(from: string, to: string, attempts = 6) {
    for (let i = 1; ; i++) {
        try {
            return await fs.promises.rename(from, to);
        } catch (err) {
            const code = (err as NodeJS.ErrnoException).code;
            if (i >= attempts || (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES")) throw err;
            await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** i));
        }
    }
}

// New files are hard-linked where the disk allows, so the textures are stored once. Files the game
// already has are copied, so editing one in the game never changes the cache.
export async function overlay(source: string, target: string) {
    for (const entry of await fs.promises.readdir(source, { withFileTypes: true })) {
        const from = path.join(source, entry.name);
        const to = path.join(target, entry.name);
        if (entry.isDirectory()) {
            await fs.promises.mkdir(to, { recursive: true });
            await overlay(from, to);
        } else if (entry.isFile()) {
            const existed = await fs.promises.rm(to).then(
                () => true,
                () => false
            );
            if (existed) await fs.promises.copyFile(from, to);
            else await fs.promises.link(from, to).catch(() => fs.promises.copyFile(from, to));
        }
    }
}
