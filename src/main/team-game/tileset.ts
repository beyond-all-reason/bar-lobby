// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { net } from "electron";
import fs from "fs";
import path from "path";
import { Readable, Transform } from "stream";
import { pipeline } from "stream/promises";
import type { ReadableStream as WebReadableStream } from "stream/web";
import { Type, type Static } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import { git } from "@main/team-game/git";
import { assertFreeSpace } from "@main/utils/disk-space";
import { extract7z } from "@main/utils/extract-7z";
import { fileExists, renameWithRetry } from "@main/utils/file";

// tileset.json names the release whose textures the game needs; they are kept out of git.
const TilesetRef = Type.Object({
    repository: Type.String({ pattern: "^\\w[\\w.-]*/\\w[\\w.-]*$" }),
    release: Type.String({ pattern: "^\\w[\\w.-]*$" }),
});
export type TilesetRef = Static<typeof TilesetRef>;

export async function readTilesetRef(gameDir: string): Promise<TilesetRef | undefined> {
    const text = await fs.promises.readFile(path.join(gameDir, "tileset.json"), "utf-8").catch(() => undefined);
    if (text === undefined) return undefined;
    const ref: unknown = JSON.parse(text);
    if (!Value.Check(TilesetRef, ref)) throw new Error('tileset.json needs "repository": "owner/name" and "release": "<tag>"');

    return ref;
}

// The GitHub sign-in git already holds.
async function githubToken() {
    const stdout = await git(["credential", "fill"], { input: "protocol=https\nhost=github.com\n\n" });
    const line = stdout.split(/\r?\n/).find((l) => l.startsWith("password="));
    if (!line) throw new Error("git has no GitHub sign-in");

    return line.slice("password=".length);
}

const API_TIMEOUT_MS = 30_000;
const STALL_TIMEOUT_MS = 60_000;

async function downloadAsset(ref: TilesetRef, target: string) {
    const auth = { Authorization: `Bearer ${await githubToken()}`, "User-Agent": "bar-lobby" };
    const releaseRes = await net.fetch(`https://api.github.com/repos/${ref.repository}/releases/tags/${ref.release}`, {
        headers: { ...auth, Accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    if (!releaseRes.ok) throw new Error(`GitHub refused ${ref.repository} ${ref.release} (${releaseRes.status})`);
    const name = `${ref.release}.7z`;
    const asset = ((await releaseRes.json()) as { assets?: { name: string; url: string; size: number }[] }).assets?.find((a) => a.name === name);
    if (!asset) throw new Error(`${ref.repository} ${ref.release} has no ${name}`);
    // Room for the archive and what it unpacks to.
    await assertFreeSpace(path.dirname(target), asset.size * 3);

    // Redirects to signed storage; the cross-origin redirect drops the Authorization header, as storage needs.
    const abort = new AbortController();
    const stalled = setTimeout(() => abort.abort(new Error(`Downloading ${name} stalled`)), STALL_TIMEOUT_MS);
    try {
        const res = await net.fetch(asset.url, { headers: { ...auth, Accept: "application/octet-stream" }, signal: abort.signal });
        if (!res.ok || !res.body) throw new Error(`Downloading ${name} failed (${res.status})`);
        const watchdog = new Transform({
            transform: (chunk, _encoding, callback) => {
                stalled.refresh();
                callback(null, chunk);
            },
        });
        await pipeline(Readable.fromWeb(res.body as WebReadableStream), watchdog, fs.createWriteStream(target), { signal: abort.signal });
    } finally {
        clearTimeout(stalled);
    }
}

const cacheName = (ref: TilesetRef) => `${ref.repository.replace("/", "_")}_${ref.release}`;

// Without any download: undefined unless the release is already unpacked.
export async function cachedTileset(cacheRoot: string, ref: TilesetRef): Promise<string | undefined> {
    const cache = path.join(cacheRoot, cacheName(ref));

    return (await fileExists(cache)) ? cache : undefined;
}

// Unpacked once per release; other releases are deleted. A cached folder is complete, since it is renamed
// into place last.
export async function ensureTileset(cacheRoot: string, ref: TilesetRef): Promise<string> {
    const name = cacheName(ref);
    const cache = path.join(cacheRoot, name);
    if (!(await fileExists(cache))) await unpack(ref, cache);
    for (const entry of await fs.promises.readdir(cacheRoot)) {
        if (entry !== name) await fs.promises.rm(path.join(cacheRoot, entry), { recursive: true, force: true });
    }

    return cache;
}

async function unpack(ref: TilesetRef, cache: string) {
    const cacheRoot = path.dirname(cache);
    const partial = `${cache}.partial`;
    const archive = `${cache}.7z`;
    await fs.promises.rm(partial, { recursive: true, force: true });
    await fs.promises.mkdir(cacheRoot, { recursive: true });
    try {
        await downloadAsset(ref, archive);
        await extract7z(archive, partial);
    } finally {
        await fs.promises.rm(archive, { force: true });
    }
    await renameWithRetry(partial, cache);
}
