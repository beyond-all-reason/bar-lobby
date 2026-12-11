// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import * as fsp from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import zlib from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@main/utils/logger", () => ({
    logger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));
vi.mock("@main/config/app", () => ({
    getGamePaths: () => [],
    getPackagePath: () => "/packages",
    getPoolPath: () => "/pool",
}));

import { parseSdpFile } from "@main/content/game/game-files";
import { GameMetadataCache } from "@main/content/game/game-metadata-cache";

function buildTestSdp(names: string[]): Buffer {
    const md5 = Buffer.alloc(16, 0xab);
    let total = 0;
    for (const name of names) {
        total += 1 + Buffer.byteLength(name, "utf-8") + 16 + 4 + 4;
    }
    const raw = Buffer.allocUnsafe(total);
    let offset = 0;
    for (const name of names) {
        const nameBuf = Buffer.from(name, "utf-8");
        raw.writeUInt8(nameBuf.length, offset++);
        nameBuf.copy(raw, offset);
        offset += nameBuf.length;
        md5.copy(raw, offset);
        offset += 16;
        raw.writeUInt32BE(0x11223344, offset);
        offset += 4;
        raw.writeUInt32BE(128, offset);
        offset += 4;
    }
    return zlib.gzipSync(raw);
}

describe("GameMetadataCache", () => {
    let tmpDir: string;
    let cacheFile: string;

    beforeEach(async () => {
        tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "bar-game-cache-"));
        cacheFile = path.join(tmpDir, "cache", "game-metadata.json");
    });

    afterEach(async () => {
        await fsp.rm(tmpDir, { recursive: true, force: true });
    });

    it("persists parsed game metadata by packageMd5 across instances", async () => {
        const writer = new GameMetadataCache(cacheFile);
        await writer.load();
        writer.set("abc123", {
            luaOptionSections: [],
            ais: [{ name: "BARb", shortName: "BARb", description: "AI" }],
        });
        await writer.flush();

        const reader = new GameMetadataCache(cacheFile);
        await reader.load();

        expect(reader.get("abc123")).toEqual({
            luaOptionSections: [],
            ais: [{ name: "BARb", shortName: "BARb", description: "AI" }],
        });
    });

    it("prunes packages that are no longer installed", async () => {
        const cache = new GameMetadataCache(cacheFile);
        await cache.load();
        cache.set("keep", { luaOptionSections: [], ais: [] });
        cache.set("drop", { luaOptionSections: [], ais: [] });
        await cache.flush();

        cache.prune(new Set(["keep"]));
        await cache.flush();

        const reloaded = new GameMetadataCache(cacheFile);
        await reloaded.load();
        expect(reloaded.get("keep")).toBeDefined();
        expect(reloaded.get("drop")).toBeUndefined();
    });

    it("keeps entries set while an earlier flush is still writing", async () => {
        const cache = new GameMetadataCache(cacheFile);
        await cache.load();
        cache.set("first", { luaOptionSections: [], ais: [] });
        const firstFlush = cache.flush();
        cache.set("second", { luaOptionSections: [], ais: [] });
        await Promise.all([firstFlush, cache.flush()]);

        const reloaded = new GameMetadataCache(cacheFile);
        await reloaded.load();
        expect(reloaded.get("first")).toBeDefined();
        expect(reloaded.get("second")).toBeDefined();
    });

    it("isn't changed by callers changing the metadata they set or got", async () => {
        const cache = new GameMetadataCache(cacheFile);
        await cache.load();
        const original = { luaOptionSections: [], ais: [{ name: "BARb", shortName: "BARb", description: "AI" }] };
        cache.set("abc123", original);
        original.ais.push({ name: "Added", shortName: "Added", description: "" });
        cache.get("abc123")!.ais.push({ name: "Added", shortName: "Added", description: "" });

        expect(cache.get("abc123")!.ais).toEqual([{ name: "BARb", shortName: "BARb", description: "AI" }]);
    });

    it("recovers cleanly from a corrupt cache file", async () => {
        await fsp.mkdir(path.dirname(cacheFile), { recursive: true });
        await fsp.writeFile(cacheFile, "{broken", "utf-8");

        const cache = new GameMetadataCache(cacheFile);
        await cache.load();

        expect(cache.get("abc123")).toBeUndefined();
    });
});

describe("parseSdpFile multi-pattern", () => {
    let tmpDir: string;

    beforeEach(async () => {
        tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "bar-sdp-"));
    });

    afterEach(async () => {
        await fsp.rm(tmpDir, { recursive: true, force: true });
    });

    it("matches multiple file patterns in a single pass", async () => {
        const sdpPath = path.join(tmpDir, "test.sdp");
        await fsp.writeFile(sdpPath, buildTestSdp(["units/armcom.lua", "modoptions.lua", "scripts/foo.bos", "luaai.lua"]));

        const entries = await parseSdpFile(sdpPath, ["modoptions.lua", "luaai.lua"]);

        expect(entries.map((entry) => entry.fileName)).toEqual(["modoptions.lua", "luaai.lua"]);
    });
});
