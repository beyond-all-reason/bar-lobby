// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { getGamePaths, getPackagePath, getPoolPath } from "@main/config/app";
import { SdpFile, SdpFileMeta } from "@main/content/game/sdp";
import { BufferStream } from "@main/utils/buffer-stream";
import { fileExists } from "@main/utils/file";
import * as fs from "fs";
import { Minimatch } from "minimatch";
import * as path from "path";
import util from "util";
import zlib from "zlib";

const gunzip = util.promisify(zlib.gunzip);

export async function parseSdpFile(sdpFilePath: string, filePattern?: string | string[]): Promise<SdpFileMeta[]> {
    const sdpFileZipped = await fs.promises.readFile(sdpFilePath);
    const sdpFile = await gunzip(sdpFileZipped);
    const bufferStream = new BufferStream(sdpFile, true);
    const fileData: SdpFileMeta[] = [];
    const patterns = filePattern === undefined ? undefined : Array.isArray(filePattern) ? filePattern : [filePattern];
    const matchers = patterns?.map((pattern) => new Minimatch(pattern));
    while (bufferStream.readStream.readableLength > 0) {
        const fileNameLength = bufferStream.readInt(1, true);
        const fileName = bufferStream.readString(fileNameLength);
        const md5 = bufferStream.read(16).toString("hex");
        const crc32 = bufferStream.read(4).toString("hex");
        const filesizeBytes = bufferStream.readInt(4, true);
        const archivePath = path.join(getPoolPath(), md5.slice(0, 2), `${md5.slice(2)}.gz`);
        if (!matchers || matchers.some((matcher) => matcher.match(fileName))) {
            fileData.push({ fileName, md5, crc32, filesizeBytes, archivePath });
        }
    }
    return fileData;
}

/** Makes a pattern relative to the game root with `/` separators, so `.sdd` and `.sdp` games match the same files. */
function normalizeGamePattern(pattern: string): string {
    const normalized = path.posix.normalize(pattern.replaceAll("\\", "/")).replace(/^\/+/, "");
    if (normalized === ".." || normalized.startsWith("../")) {
        throw new Error(`Game file pattern escapes the game root: ${pattern}`);
    }
    return normalized;
}

/**
 * @param filePattern glob pattern (or list of patterns) for which files to retrieve
 * @example getGameFiles("Beyond All Reason test-16289-b154c3d", "units/CorAircraft/T2/*.lua")
 */
export async function getGameFiles(packageMd5: string, filePattern: string | string[], parseData?: false): Promise<SdpFileMeta[]>;
export async function getGameFiles(packageMd5: string, filePattern: string | string[], parseData?: true): Promise<SdpFile[]>;
export async function getGameFiles(packageMd5: string, filePattern: string | string[], parseData = false): Promise<SdpFileMeta[] | SdpFile[]> {
    const patterns = (Array.isArray(filePattern) ? filePattern : [filePattern]).map(normalizeGamePattern);
    // Custom game versions are stored in the games directory
    if (packageMd5.endsWith(".sdd")) {
        const gameDirName = packageMd5;
        const sdpFiles: Array<SdpFileMeta & { data?: Buffer }> = [];
        const customGameDir = await (async () => {
            for (const gamesDir of getGamePaths()) {
                const customGameDir = path.join(gamesDir, gameDirName);
                if (await fileExists(customGameDir)) {
                    return customGameDir;
                }
            }
            throw new Error(`Custom game directory not found for: ${gameDirName}`);
        })();
        const matches = await Array.fromAsync(fs.promises.glob(patterns, { cwd: customGameDir }));
        const files = matches.map((entry) => path.join(customGameDir, entry));
        for (const file of files) {
            const sdpData = {
                archivePath: file,
                fileName: path.parse(file).base,
                crc32: "",
                md5: "",
                filesizeBytes: 0,
            };
            if (parseData) {
                const data = await fs.promises.readFile(file);
                sdpFiles.push({ ...sdpData, data });
            } else {
                sdpFiles.push(sdpData);
            }
        }
        return sdpFiles;
    }
    // Normal game versions are stored in the packages directory
    const filePath = path.join(getPackagePath(), `${packageMd5}.sdp`);
    const sdpEntries = await parseSdpFile(filePath, patterns);
    if (!parseData) {
        return sdpEntries;
    }
    const sdpFiles: SdpFile[] = [];
    for (const sdpEntry of sdpEntries) {
        const archiveFilePath = path.join(getPoolPath(), sdpEntry.md5.slice(0, 2), `${sdpEntry.md5.slice(2)}.gz`);
        const archiveFile = await fs.promises.readFile(archiveFilePath);
        const data = await gunzip(archiveFile);
        sdpFiles.push({ ...sdpEntry, data });
    }
    return sdpFiles;
}
