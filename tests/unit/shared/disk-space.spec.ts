// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { formatBytes, insufficientSpaceOf, InsufficientSpaceError } from "@shared/disk-space";

const shortfall = { path: "C:\\Games\\BAR\\assets", freeBytes: 5 * 1024 * 1024, neededBytes: 2 * 1024 * 1024 * 1024 };

describe("insufficientSpaceOf", () => {
    it("reads the figures off the error itself", () => {
        expect(insufficientSpaceOf(new InsufficientSpaceError(shortfall))).toEqual(shortfall);
    });

    // What ipcRenderer.invoke rejects with, and then what ipcCall wraps that in.
    it("reads the figures back out of the message once it has crossed IPC", () => {
        const carried = new Error(`Error invoking remote method 'content:ensure': ${new InsufficientSpaceError(shortfall).toString()}`);
        const wrapped = new Error(`content:ensure failed: ${carried.message}`, { cause: carried });

        expect(insufficientSpaceOf(carried)).toEqual(shortfall);
        expect(insufficientSpaceOf(wrapped)).toEqual(shortfall);
    });

    it("is nothing for any other failure", () => {
        expect(insufficientSpaceOf(new Error("Error invoking remote method 'content:ensure': Error: ENOSPC"))).toBeUndefined();
        expect(insufficientSpaceOf(new Error("InsufficientSpaceError: insufficient_space: {not json}"))).toBeUndefined();
        expect(insufficientSpaceOf(new Error('InsufficientSpaceError: insufficient_space: {"path":"/a"}'))).toBeUndefined();
        expect(insufficientSpaceOf(new InsufficientSpaceError(shortfall).toString())).toBeUndefined();
    });
});

describe("formatBytes", () => {
    it("uses the largest unit that keeps the figure at or above one", () => {
        expect(formatBytes(512)).toBe("512 B");
        expect(formatBytes(1536)).toBe("1.5 KB");
        expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe("2.0 GB");
    });
});
