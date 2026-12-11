// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import * as fsp from "node:fs/promises";
import * as path from "node:path";
import { logger } from "@main/utils/logger";

const log = logger("map-name-cache.ts");

const CACHE_FORMAT_VERSION = 1;

export interface MapNameCacheEntry {
    size: number;
    mtimeMs: number;
    springName: string;
}

interface PersistedMapNameCache {
    formatVersion: number;
    entries: Record<string, MapNameCacheEntry>;
}

export async function statMapFile(filePath: string): Promise<{ size: number; mtimeMs: number } | null> {
    try {
        const stats = await fsp.stat(filePath);
        return { size: stats.size, mtimeMs: stats.mtimeMs };
    } catch {
        return null;
    }
}

export class MapNameCache {
    private readonly entries = new Map<string, MapNameCacheEntry>();
    private loaded = false;
    private dirty = false;

    public constructor(private readonly cachePath?: string) {}

    public async load(): Promise<void> {
        if (this.loaded) return;
        this.loaded = true;
        if (!this.cachePath) return;

        try {
            const raw = await fsp.readFile(this.cachePath, "utf-8");
            const parsed = JSON.parse(raw) as Partial<PersistedMapNameCache>;
            if (parsed.formatVersion !== CACHE_FORMAT_VERSION || !parsed.entries || typeof parsed.entries !== "object") {
                return;
            }
            for (const [filePath, entry] of Object.entries(parsed.entries)) {
                if (entry && typeof entry.size === "number" && typeof entry.mtimeMs === "number" && typeof entry.springName === "string" && entry.springName.length > 0) {
                    this.entries.set(filePath, entry);
                }
            }
        } catch (err) {
            if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
                log.warn(`Could not read map name cache ${this.cachePath}, rebuilding it: ${err}`);
            }
        }
    }

    public get(filePath: string, size: number, mtimeMs: number): string | undefined {
        const entry = this.entries.get(filePath);
        if (!entry) return undefined;
        if (entry.size !== size || entry.mtimeMs !== mtimeMs) return undefined;
        return entry.springName;
    }

    public set(filePath: string, size: number, mtimeMs: number, springName: string): void {
        const prev = this.entries.get(filePath);
        if (prev && prev.size === size && prev.mtimeMs === mtimeMs && prev.springName === springName) {
            return;
        }
        this.entries.set(filePath, { size, mtimeMs, springName });
        this.dirty = true;
    }

    public prune(activePaths: ReadonlySet<string>): void {
        for (const filePath of this.entries.keys()) {
            if (!activePaths.has(filePath)) {
                this.entries.delete(filePath);
                this.dirty = true;
            }
        }
    }

    public async flush(): Promise<void> {
        if (!this.dirty || !this.cachePath) return;

        const payload: PersistedMapNameCache = {
            formatVersion: CACHE_FORMAT_VERSION,
            entries: Object.fromEntries(this.entries),
        };
        const tmpPath = `${this.cachePath}.tmp`;
        try {
            await fsp.mkdir(path.dirname(this.cachePath), { recursive: true });
            await fsp.writeFile(tmpPath, JSON.stringify(payload), "utf-8");
            await fsp.rename(tmpPath, this.cachePath);
            this.dirty = false;
        } catch (err) {
            log.warn(`Could not write map name cache ${this.cachePath}: ${err}`);
            await fsp.rm(tmpPath, { force: true }).catch(() => undefined);
        }
    }
}
