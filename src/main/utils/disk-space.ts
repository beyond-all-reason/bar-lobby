// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";
import path from "path";
import { InsufficientSpaceError } from "@shared/disk-space";
import { logger } from "@main/utils/logger";

const log = logger("disk-space.ts");

// bavail rather than bfree: the reserved blocks bfree counts are not ours to write into.
async function freeBytes(directory: string) {
    const stats = await fs.promises.statfs(await nearestExisting(directory));

    return stats.bavail * stats.bsize;
}

// A destination is often a folder about to be created, and statfs needs something that is there.
async function nearestExisting(directory: string) {
    let current = path.resolve(directory);
    while (!(await fs.promises.stat(current).catch(() => null))) {
        const parent = path.dirname(current);
        if (parent === current) {
            break;
        }
        current = parent;
    }

    return current;
}

// Refusing up front beats failing partway with whatever error the filesystem gave, after the disk has
// already been filled. A volume we cannot measure is not treated as full: being unable to check is not a
// reason to stop someone.
export async function assertFreeSpace(directory: string, neededBytes: number) {
    let free: number;

    try {
        free = await freeBytes(directory);
    } catch (err) {
        log.warn(`Could not read free space for ${directory}, continuing anyway`, err);

        return;
    }

    if (free < neededBytes) {
        throw new InsufficientSpaceError({ path: directory, freeBytes: free, neededBytes });
    }
}
