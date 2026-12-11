// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { net } from "electron";
import * as fs from "fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { removeFromArray } from "$/jaz-ts-utils/object";
import * as path from "path";
import { EngineAI, EngineVersion } from "@main/content/engine/engine-version";
import { DownloadInfo } from "../downloads";
import { parseLuaTable } from "@main/utils/parse-lua-table";
import { parseLuaOptions } from "@main/utils/parse-lua-options";
import { logger } from "@main/utils/logger";
import { fileExists } from "@main/utils/file";
import { extract7z } from "@main/utils/extract-7z";
import { getEngineReleaseInfo, type EngineReleaseInfo } from "@main/config/content-sources";
import { AbstractContentAPI } from "@main/content/abstract-content";
import { getEnginePath } from "@main/config/app";
import { getDefaultEngineVersion } from "@main/config/install-defaults";
import { compareEngineVersions, isCompatibleEngineVersion } from "@main/content/engine/engine-version-order";
import { holdChecksums } from "@main/utils/checksums";
import { holdEngineDir } from "@main/content/engine/engine-dir-lock";
import { getConfigVars, relistConfigVars } from "@main/game/engine-config/config-vars";

const log = logger("engine-provider.ts");

const PROGRESS_INTERVAL_MS = 250;

export class EngineProvider extends AbstractContentAPI<string, EngineVersion> {
    protected get engineDirs() {
        return getEnginePath();
    }

    public override async init() {
        log.info("Initializing engine content API");
        try {
            const files = await fs.promises.readdir(this.engineDirs, { withFileTypes: true });
            const dirs = files
                .filter((file) => file.isDirectory() || file.isSymbolicLink())
                .map((dir) => dir.name)
                .filter((dir) => isCompatibleEngineVersion(dir));
            log.info(`Found ${dirs.length} installed engine versions`);
            for (const dir of dirs) {
                log.info(`-- Engine ${dir}`);
                const ais = await this.parseAis(dir);
                this.availableVersions.set(dir, { id: dir, ais, installed: true });
            }
        } catch (err) {
            if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
                log.error(err);
            }
        }
        this.checkIfDefaultIsNew();
        log.info(`Found ${this.availableVersions.size} engine versions total.`);
        // Ready before the first game ends, when settings the engine removed are told apart from deprecated ones.
        // Every installed version, since a locked campaign engine is played as well as the default. Each is
        // listed once ever, all at once, each with its own scratch files.
        for (const version of this.getInstalledVersionsNewestFirst()) {
            void getConfigVars(version.id);
        }
        return this;
    }

    public async reinit() {
        await fs.promises.mkdir(this.engineDirs, { recursive: true });
        this.availableVersions.clear();
        await this.init();
    }

    public isVersionInstalled(id: string): boolean {
        return this.availableVersions.get(id)?.installed ?? false;
    }

    public getDefaultEngine() {
        return this.availableVersions.get(getDefaultEngineVersion());
    }

    public getInstalledVersionsNewestFirst() {
        return this.availableVersions
            .values()
            .filter((version) => version.installed)
            .toArray()
            .sort((a, b) => compareEngineVersions(b.id, a.id));
    }

    public getNewestInstalledVersion() {
        return this.getInstalledVersionsNewestFirst().at(0);
    }

    protected checkIfDefaultIsNew() {
        if (!this.availableVersions.has(getDefaultEngineVersion())) {
            this.availableVersions.set(getDefaultEngineVersion(), {
                id: getDefaultEngineVersion(),
                ais: [],
                installed: false,
            });
        }
    }

    public async downloadEngine(version?: string) {
        const engineVersion = version || getDefaultEngineVersion();
        const downloadInfo: DownloadInfo = {
            type: "engine",
            id: engineVersion,
            name: engineVersion,
            currentBytes: 0,
            totalBytes: 1,
            progress: 0,
        };
        try {
            if (this.isVersionInstalled(engineVersion)) {
                return;
            }
            const engineInfo = await getEngineReleaseInfo(engineVersion);
            this.currentDownloads.push(downloadInfo);
            this.downloadStarted(downloadInfo);
            log.info(`Downloading engine: ${engineVersion}`);
            const downloadedFilePath = path.join(this.engineDirs, engineInfo.filename);
            const engineDestinationPath = path.join(this.engineDirs, engineVersion);
            await fs.promises.mkdir(this.engineDirs, { recursive: true });
            try {
                await this.downloadFromMirrors(engineInfo, downloadedFilePath, downloadInfo);
                log.info(`Extracting <${engineInfo.filename}> to ${engineDestinationPath}`);
                downloadInfo.phase = "extracting";
                this.downloadProgress(downloadInfo);
                try {
                    await extract7z(downloadedFilePath, engineDestinationPath);
                } catch (err) {
                    // A partial engine directory would be listed as an installed version on the next start.
                    await fs.promises.rm(engineDestinationPath, { recursive: true, force: true }).catch(() => undefined);
                    throw err;
                }
            } finally {
                await fs.promises.rm(downloadedFilePath, { force: true }).catch(() => undefined);
            }
            removeFromArray(this.currentDownloads, downloadInfo);
            log.info(`Extracted engine <${engineInfo.filename}>`);
            await this.downloadComplete(downloadInfo);
            log.info(`Downloaded engine: ${engineVersion}`);
            return engineVersion;
        } catch (err) {
            log.error(err);
            if (this.currentDownloads.includes(downloadInfo)) {
                removeFromArray(this.currentDownloads, downloadInfo);
                this.downloadFailed(downloadInfo);
            }
            throw new Error(`Failed to download engine version ${engineVersion}: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    protected async downloadFromMirrors(engineInfo: EngineReleaseInfo, filePath: string, downloadInfo: DownloadInfo) {
        if (engineInfo.mirrors.length === 0) {
            throw new Error("No download mirrors listed");
        }
        const failures: string[] = [];
        for (const mirror of engineInfo.mirrors) {
            try {
                await this.downloadArchive(mirror, filePath, downloadInfo, engineInfo.size);
                return;
            } catch (err) {
                const reason = err instanceof Error ? err.message : String(err);
                log.warn(`Engine download from ${mirror} failed: ${reason}`);
                failures.push(`${mirror}: ${reason}`);
            }
        }
        throw new Error(failures.join("; "));
    }

    protected async downloadArchive(url: string, filePath: string, downloadInfo: DownloadInfo, fallbackSize: number) {
        const response = await net.fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} ${response.statusText}`);
        }
        if (!response.body) {
            throw new Error("Empty response body");
        }
        // With a content encoding, Content-Length counts the encoded bytes, while the stream yields decoded ones.
        const encoding = response.headers.get("content-encoding");
        const contentLength = encoding && encoding.toLowerCase() !== "identity" ? NaN : Number(response.headers.get("content-length"));
        downloadInfo.totalBytes = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : fallbackSize || -1;
        downloadInfo.currentBytes = 0;
        let lastProgressAt = 0;
        const progressTransform = new Transform({
            transform: (chunk: Buffer, _encoding, callback) => {
                downloadInfo.currentBytes += chunk.byteLength;
                const now = Date.now();
                if (now - lastProgressAt >= PROGRESS_INTERVAL_MS) {
                    lastProgressAt = now;
                    this.downloadProgress(downloadInfo);
                }
                callback(null, chunk);
            },
            flush: (callback) => {
                this.downloadProgress(downloadInfo);
                callback();
            },
        });
        await pipeline(Readable.fromWeb(response.body as NodeReadableStream<Uint8Array>), progressTransform, fs.createWriteStream(filePath));
    }

    public async uninstallVersion(version: EngineVersion | string) {
        if (typeof version === "object") {
            version = version.id;
        }
        const engineDir = path.join(this.engineDirs, version);
        // Checksums and config variable listings run the engine out of this directory.
        await holdChecksums(() => holdEngineDir(version, () => fs.promises.rm(engineDir, { force: true, recursive: true })));
        this.availableVersions.delete(version);
    }

    protected override async downloadComplete(downloadInfo: DownloadInfo) {
        log.debug(`Download complete: ${downloadInfo.name}`);
        const ais = await this.parseAis(downloadInfo.name);
        this.availableVersions.set(downloadInfo.name, { id: downloadInfo.name, ais, installed: true });
        void relistConfigVars(downloadInfo.name);
        super.downloadComplete(downloadInfo);
    }

    protected async parseAis(engineVersion: string): Promise<EngineAI[]> {
        const ais: EngineAI[] = [];
        const aisPath = path.join(this.engineDirs, engineVersion, "AI", "Skirmish");
        const aiDirs = await fs.promises.readdir(aisPath);
        for (const aiDir of aiDirs) {
            try {
                const ai = await this.parseAi(path.join(aisPath, aiDir));
                ais.push(ai);
            } catch (err) {
                console.error(`Error parsing AI: ${aiDir}`, err);
            }
        }
        return ais;
    }

    protected async parseAi(aiPath: string): Promise<EngineAI> {
        const aiInfoMatches = (await Array.fromAsync(fs.promises.glob("**/AIInfo.lua", { cwd: aiPath }))).sort();
        if (aiInfoMatches.length === 0) {
            throw new Error(`AIInfo.lua not found in ${aiPath}`);
        }
        // AIInfo.lua and AIOptions.lua must come from the same version directory
        let aiInfoPath: string | undefined;
        let aiOptionsPath: string | undefined;
        for (const aiInfoMatch of aiInfoMatches) {
            const candidate = path.join(aiPath, path.dirname(aiInfoMatch), "AIOptions.lua");
            if (await fileExists(candidate)) {
                aiInfoPath = path.join(aiPath, aiInfoMatch);
                aiOptionsPath = candidate;
                break;
            }
        }
        if (aiInfoPath === undefined || aiOptionsPath === undefined) {
            throw new Error(`AIOptions.lua not found next to any AIInfo.lua in ${aiPath}`);
        }
        const aiInfoFile = await fs.promises.readFile(aiInfoPath);
        const aiInfoFields = parseLuaTable(aiInfoFile);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const aiInfo: Record<string, any> = {};
        for (const field of aiInfoFields) {
            aiInfo[field.key] = field.value;
        }
        const aiOptionsFile = await fs.promises.readFile(aiOptionsPath);
        const aiOptions = parseLuaOptions(aiOptionsFile);
        return {
            shortName: aiInfo.shortName,
            name: aiInfo.name,
            description: aiInfo.description,
            version: aiInfo.version,
            options: aiOptions,
        };
    }

    //TODO move this check to front
    // protected async cleanupOldVersions() {
    //     log.info("Cleaning up old engine versions");
    //     const maxDays = 90;
    //     const oldestDate = new Date();
    //     oldestDate.setDate(oldestDate.getDate() - maxDays);
    //     const versionsToRemove = await cacheDb.selectFrom("engineVersion").where("lastLaunched", "<", oldestDate).select("id").execute();
    //     for (const version of versionsToRemove) {
    //         await this.uninstallVersion(version.id);
    //     }
    // }
}

export const engineProvider = new EngineProvider();
