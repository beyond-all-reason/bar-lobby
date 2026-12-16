// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

/**
 * Whether a path relative to the pack's planets folder may be appended to its URL: plain names joined by "/", no
 * step up and nothing absolute. Main refuses ".." as well; this keeps a bad data file from even asking.
 */
export function plainPath(relative: string): boolean {
    return relative.length > 0 && relative.split("/").every((part) => /^[\w.-]+$/.test(part) && part !== "." && part !== "..");
}
