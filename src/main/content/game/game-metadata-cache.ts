// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import * as fsp from "node:fs/promises";
import * as path from "node:path";
import type { GameAI } from "@main/content/game/game-version";
import type { LuaOptionSection } from "@main/content/game/lua-options";
import { logger } from "@main/utils/logger";

const log = logger("game-metadata-cache.ts");

// Bump when the cached shape or the parsers that fill it (parseLuaOptions, parseAis) change, or
// installed packages keep their old parsed metadata.
const CACHE_FORMAT_VERSION = 1;

export interface CachedGameMetadata {
    luaOptionSections: LuaOptionSection[];
    ais: GameAI[];
}

interface PersistedGameMetadataCache {
    formatVersion: number;
    entries: Record<string, CachedGameMetadata>;
}

export class GameMetadataCache {
    private readonly entries = new Map<string, CachedGameMetadata>();
    private loaded = false;
    private dirty = false;
    private flushing: Promise<void> = Promise.resolve();

    public constructor(private readonly cachePath?: string) {}

    public async load(): Promise<void> {
        if (this.loaded) return;
        this.loaded = true;
        if (!this.cachePath) return;

        try {
            const raw = await fsp.readFile(this.cachePath, "utf-8");
            const parsed = JSON.parse(raw) as Partial<PersistedGameMetadataCache>;
            if (parsed.formatVersion !== CACHE_FORMAT_VERSION || !parsed.entries || typeof parsed.entries !== "object") {
                return;
            }
            for (const [packageMd5, entry] of Object.entries(parsed.entries)) {
                if (entry && Array.isArray(entry.luaOptionSections) && Array.isArray(entry.ais)) {
                    this.entries.set(packageMd5, entry);
                }
            }
        } catch (err) {
            if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
                log.warn(`Could not read game metadata cache ${this.cachePath}, rebuilding it: ${err}`);
            }
        }
    }

    // Entries are copied in and out so callers changing their GameVersion can't change what gets persisted.
    public get(packageMd5: string): CachedGameMetadata | undefined {
        const entry = this.entries.get(packageMd5);
        return entry && structuredClone(entry);
    }

    public set(packageMd5: string, metadata: CachedGameMetadata): void {
        this.entries.set(packageMd5, structuredClone(metadata));
        this.dirty = true;
    }

    public prune(activePackageMd5s: ReadonlySet<string>): void {
        for (const packageMd5 of this.entries.keys()) {
            if (!activePackageMd5s.has(packageMd5)) {
                this.entries.delete(packageMd5);
                this.dirty = true;
            }
        }
    }

    // Overlapping scans share the tmp file, so writes queue behind each other.
    public flush(): Promise<void> {
        this.flushing = this.flushing.then(() => this.write());
        return this.flushing;
    }

    private async write(): Promise<void> {
        if (!this.dirty || !this.cachePath) return;

        this.dirty = false;
        const payload: PersistedGameMetadataCache = {
            formatVersion: CACHE_FORMAT_VERSION,
            entries: Object.fromEntries(this.entries),
        };
        const tmpPath = `${this.cachePath}.tmp`;
        try {
            await fsp.mkdir(path.dirname(this.cachePath), { recursive: true });
            await fsp.writeFile(tmpPath, JSON.stringify(payload), "utf-8");
            await fsp.rename(tmpPath, this.cachePath);
        } catch (err) {
            this.dirty = true;
            log.warn(`Could not write game metadata cache ${this.cachePath}: ${err}`);
            await fsp.rm(tmpPath, { force: true }).catch(() => undefined);
        }
    }
}
