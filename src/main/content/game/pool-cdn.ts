// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { getAssetsPath, getPoolPath } from "@main/config/app";
import { EDITION, EDITION_FEATURES } from "@main/config/edition";
import * as fs from "fs";
import path from "path";
import { DownloaderHelper } from "node-downloader-helper";
import { logger } from "@main/utils/logger";

import type { DownloadInfo } from "@main/content/downloads";
import { Downloader } from "@main/content/abstract-content";
import { downloadSlots } from "@main/content/download-slots";
import { removeFromArray } from "$/jaz-ts-utils/object";
import { extract7z } from "@main/utils/extract-7z";
import { configService } from "@main/services/config.service";
import { MIN_FREE_BYTES_TO_ACQUIRE } from "@main/config/content-policy";
import { assertFreeSpace } from "@main/utils/disk-space";

const log = logger("pool-cdn.ts");

export class PoolCdnDownloader extends Downloader {
    /**
     * Download and extract pool data from the pool CDN.
     *
     * Will try to reuse an existing archive download if it exists (DownloadHelper will resume download).
     *
     * Only seeds a game download, so an edition that does not download games has no use for it, and it
     * writes into the assets directory.
     */
    public async preloadPoolData() {
        if (!EDITION_FEATURES.downloadEngineAndGame) {
            log.info(`Skipping pool data: the ${EDITION} edition does not download games`);
            return;
        }

        // Outside the content API, so it does not get that check for free. The archive and what it
        // extracts to are both on disk until extraction finishes.
        await assertFreeSpace(getAssetsPath(), MIN_FREE_BYTES_TO_ACQUIRE);

        return downloadSlots.use(() => this.downloadPoolData());
    }

    private async downloadPoolData() {
        log.info("Downloading pool data");
        await fs.promises.mkdir(getPoolPath(), { recursive: true });

        const downloadInfo: DownloadInfo = {
            type: "game",
            id: "pool-data",
            name: "pool-data",
            currentBytes: 0,
            totalBytes: 1,
            progress: 0,
        };
        this.currentDownloads.push(downloadInfo);
        this.downloadStarted(downloadInfo);

        const dlFilePath = path.join(getAssetsPath(), "data.7z");
        const dl = new DownloaderHelper(`${configService.getConfig().initialPoolDataUrl}/data.7z`, getAssetsPath(), {
            fileName: "data.7z",
            timeout: 10000,
            retry: { maxRetries: 3, delay: 1000 },
            override: true,
            resumeIfFileExists: true,
            resumeOnIncomplete: true,
            removeOnStop: false,
            removeOnFail: false,
        });
        dl.on("start", () => {
            log.info("Pool data download started");
        });
        dl.on("end", () => {
            log.info("Pool data download complete");
        });
        dl.on("error", (error) => {
            console.error("Pool data download failed", error);
            this.downloadFailed(downloadInfo);
        });
        dl.on("progress.throttled", (stats) => {
            const progress = stats.progress.toFixed(2);
            log.debug(`Pool data download progress: ${progress}%`);

            downloadInfo.currentBytes = stats.downloaded;
            downloadInfo.totalBytes = stats.total;
            this.downloadProgress(downloadInfo);
        });

        try {
            await dl.start();
        } finally {
            removeFromArray(this.currentDownloads, downloadInfo);
        }

        downloadInfo.phase = "extracting";
        this.downloadProgress(downloadInfo);

        await extract7z(dlFilePath, getPoolPath());
        log.info("Pool data extracted");

        await fs.promises.rm(dlFilePath);
        log.debug(dlFilePath, "Deleted downloaded pool cdn file");

        this.downloadComplete(downloadInfo);
    }
}

export const poolCdnDownloader = new PoolCdnDownloader();
