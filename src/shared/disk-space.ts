// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Sent as figures so the renderer words them itself.
export type InsufficientSpace = { path: string; freeBytes: number; neededBytes: number };

export class InsufficientSpaceError extends Error {
    readonly shortfall: InsufficientSpace;

    constructor(shortfall: InsufficientSpace) {
        super(`insufficient_space: ${JSON.stringify(shortfall)}`);
        this.name = "InsufficientSpaceError";
        this.shortfall = shortfall;
    }
}

// An error thrown in main reaches the renderer as its message alone, prefixed by whatever carried it, so
// past the IPC boundary the figures are read back out of the message they were written into.
const shortfallInMessage = /InsufficientSpaceError: insufficient_space: (\{.*\})/;

export function insufficientSpaceOf(error: unknown): InsufficientSpace | undefined {
    if (error instanceof InsufficientSpaceError) {
        return error.shortfall;
    }

    const match = error instanceof Error ? shortfallInMessage.exec(error.message) : null;
    if (!match) {
        return undefined;
    }

    try {
        const { path, freeBytes, neededBytes } = JSON.parse(match[1]);
        if (typeof path === "string" && typeof freeBytes === "number" && typeof neededBytes === "number") {
            return { path, freeBytes, neededBytes };
        }
    } catch {
        // Not one of ours after all.
    }

    return undefined;
}

export function formatBytes(bytes: number) {
    const units = ["B", "KB", "MB", "GB", "TB"];
    let value = bytes;
    let unit = 0;

    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }

    return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}
