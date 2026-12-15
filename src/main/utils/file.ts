// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";

export async function isFileInUse(filePath: string): Promise<boolean> {
    try {
        const file = await fs.promises.open(filePath, fs.constants.O_RDONLY | 0x10000000);
        await file.close();
        return false;
    } catch {
        return true;
    }
}

export async function fileExists(filePath: string): Promise<boolean> {
    try {
        await fs.promises.access(filePath, fs.constants.F_OK);
        return true;
    } catch {
        return false;
    }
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
