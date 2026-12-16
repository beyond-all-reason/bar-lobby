// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import * as fsp from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@main/utils/logger", () => ({
    logger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import { MapNameCache } from "@main/content/maps/map-name-cache";

describe("MapNameCache", () => {
    let tmpDir: string;
    let cacheFile: string;

    beforeEach(async () => {
        tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "bar-map-cache-"));
        cacheFile = path.join(tmpDir, "cache", "map-names.json");
    });

    afterEach(async () => {
        await fsp.rm(tmpDir, { recursive: true, force: true });
    });

    it("persists entries across instances and hits when size and mtime match", async () => {
        const writer = new MapNameCache(cacheFile);
        await writer.load();
        writer.set("/maps/supreme.sd7", 12345, 1700000000000, "Supreme Isthmus v1.0");
        await writer.flush();

        const reader = new MapNameCache(cacheFile);
        await reader.load();

        expect(reader.get("/maps/supreme.sd7", 12345, 1700000000000)).toBe("Supreme Isthmus v1.0");
    });

    it("misses when size or mtime changes", async () => {
        const cache = new MapNameCache(cacheFile);
        await cache.load();
        cache.set("/maps/supreme.sd7", 12345, 1700000000000, "Supreme Isthmus v1.0");

        expect(cache.get("/maps/supreme.sd7", 99999, 1700000000000)).toBeUndefined();
        expect(cache.get("/maps/supreme.sd7", 12345, 1700000000001)).toBeUndefined();
    });

    it("prunes entries no longer on disk and persists the removal", async () => {
        const cache = new MapNameCache(cacheFile);
        await cache.load();
        cache.set("/maps/a.sd7", 100, 1000, "Map A");
        cache.set("/maps/b.sd7", 200, 2000, "Map B");
        await cache.flush();

        cache.prune(new Set(["/maps/a.sd7"]));
        await cache.flush();

        const reloaded = new MapNameCache(cacheFile);
        await reloaded.load();
        expect(reloaded.get("/maps/a.sd7", 100, 1000)).toBe("Map A");
        expect(reloaded.get("/maps/b.sd7", 200, 2000)).toBeUndefined();
    });

    it("recovers cleanly from a corrupt cache file", async () => {
        await fsp.mkdir(path.dirname(cacheFile), { recursive: true });
        await fsp.writeFile(cacheFile, "{not valid json", "utf-8");

        const cache = new MapNameCache(cacheFile);
        await cache.load();

        expect(cache.get("/maps/a.sd7", 100, 1000)).toBeUndefined();
    });
});
