// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { net } from "electron";
import { ipcMain } from "@main/typed-ipc";
import { LOGS_PATH, WRITE_DATA_PATH } from "@main/config/app";
import path from "path";
import { glob, stat, rm, cp, readFile } from "fs/promises";
import { packSpecificFiles } from "@main/utils/pack-7z";
import { randomBytes } from "crypto";
import { logger } from "@main/utils/logger";
import { LOG_FILE_NAME } from "@main/utils/log-file-name";
import { configService } from "@main/services/config.service";
import type { logLevels } from "@shared/log-levels";

const PACK_COPY_GLOB = "*most_recent.log";
const INFOLOG_FILE_NAME = "infolog.txt";

async function getSortedLogFiles() {
    type logData = {
        createTime: number;
        logPath: string;
    };

    // Get the log files from the log directory.
    const fileList: string[] = [];
    for await (const entry of glob("*.log", { cwd: LOGS_PATH })) {
        if (!LOG_FILE_NAME.test(entry)) continue;
        const logPath = path.join(LOGS_PATH, entry);
        fileList.push(logPath);
    }

    // Sort them based on descending file creation time.
    const fileDataList: logData[] = await Promise.all(
        fileList.map(async (logPath) => {
            const statData = await stat(logPath);
            return {
                createTime: statData.birthtimeMs,
                logPath: logPath,
            };
        })
    );
    fileDataList.sort((a, b) => {
        return b.createTime - a.createTime;
    });

    return fileDataList.map((logFile) => logFile.logPath);
}

export async function purgeLogFiles() {
    const fileList = await getSortedLogFiles();

    // Keep only the 14 most recent log files.
    const filesToDelete = fileList.slice(14);

    // Get the 7 most recent files to upload.
    const mostRecentFiles = fileList.slice(0, 7);

    for await (const logFilePath of filesToDelete) {
        await rm(logFilePath);
    }

    // Delete all zip files
    for await (const entry of glob("*.zip", { cwd: LOGS_PATH })) {
        const zipPath = path.join(LOGS_PATH, entry);
        await rm(zipPath);
    }

    // Delete copies left behind by an interrupted pack.
    for await (const entry of glob(PACK_COPY_GLOB, { cwd: LOGS_PATH })) {
        await rm(path.join(LOGS_PATH, entry));
    }
    await rm(path.join(LOGS_PATH, INFOLOG_FILE_NAME), { force: true });

    return mostRecentFiles;
}

export async function packLogFiles() {
    // Send only the 7 most recent log files.
    const filesToPack = await purgeLogFiles();

    // Copy the current log file into it's own file to upload to avoid lock issue.
    const currentFile = filesToPack.shift();

    // Throw error if no files to pack yet.
    if (currentFile == undefined) {
        throw new Error("No log files to pack.");
    }

    const newFileName = `${path.basename(currentFile, ".log")}most_recent.log`;
    const newFilePath = path.join(LOGS_PATH, newFileName);
    filesToPack.unshift(newFilePath);

    await cp(currentFile, newFilePath);

    // Include the latest engine infolog.txt when present so crashes can be fed directly
    // into stacktrace_translator without multi-game lobby log noise or size limits.
    const infologSourcePath = path.join(WRITE_DATA_PATH, INFOLOG_FILE_NAME);
    const infologCopyPath = path.join(LOGS_PATH, INFOLOG_FILE_NAME);
    let copiedInfolog = false;
    try {
        await cp(infologSourcePath, infologCopyPath);
        filesToPack.push(infologCopyPath);
        copiedInfolog = true;
    } catch {
        // Missing or unreadable infolog.txt should not prevent packing lobby logs.
    }

    // Pack the files into the ZIP file.
    const archiveTime = new Date()
        .toISOString()
        .replace(/[^0-9T]/g, "")
        .substring(0, 13);
    const archiveRandom = randomBytes(6).toString("base64url");
    const archiveFile = `logs-${archiveTime}-${archiveRandom}.zip`;
    const archivePath = path.join(LOGS_PATH, archiveFile);

    try {
        await packSpecificFiles(archivePath, filesToPack);
    } finally {
        await rm(newFilePath, { force: true });
        if (copiedInfolog) {
            await rm(infologCopyPath, { force: true });
        }
    }

    return archivePath;
}

export async function uploadLogFiles() {
    const archivePath = await packLogFiles().catch(() => {
        throw new Error("Could not upload log because no logs to pack.");
    });

    const archiveFile = path.basename(archivePath);
    const uploadUrl = configService.getConfig().logUploadUrl + archiveFile;
    const dataToUpload = await readFile(archivePath);

    try {
        const response = await net.fetch(uploadUrl, {
            method: "PUT",
            headers: {
                "content-type": "application/zip",
            },
            body: new Uint8Array(dataToUpload),
        });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} ${response.statusText}`);
        }
    } catch {
        throw new Error("Could not upload log file.");
    }

    // Delete the ZIP file after upload
    await rm(archivePath, { force: true });

    return uploadUrl;
}

async function log(fileName: string, level: logLevels, msg: string) {
    const logInstance = logger(fileName, {
        source: "renderer",
        separator: " - ",
        level: "debug",
    });

    switch (level) {
        case "debug":
            logInstance.debug(msg);
            break;
        case "info":
            logInstance.info(msg);
            break;
        case "error":
            logInstance.error(msg);
            break;
        case "fatal":
            logInstance.fatal(msg);
            break;
    }
}

function registerIpcHandlers() {
    ipcMain.handle("log:purge", purgeLogFiles);
    ipcMain.handle("log:pack", packLogFiles);
    ipcMain.handle("log:upload", uploadLogFiles);
    ipcMain.handle("log:log", async (_, fileName: string, level: logLevels, msg: string) => log(fileName, level, msg));
}

export const logService = {
    registerIpcHandlers,
};
