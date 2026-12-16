// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

const { existing, statfs } = vi.hoisted(() => ({
    existing: new Set<string>(),
    statfs: vi.fn<(directory: string) => Promise<{ bavail: number; bsize: number }>>(async () => ({ bavail: 0, bsize: 4096 })),
}));

vi.mock("fs", () => ({
    default: {
        promises: {
            statfs,
            stat: async (target: string) => {
                if (!existing.has(target)) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });

                return {};
            },
        },
    },
}));
vi.mock("@main/utils/logger", () => ({
    logger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

const path = await import("path");
const { assertFreeSpace } = await import("@main/utils/disk-space");
const { InsufficientSpaceError } = await import("@shared/disk-space");

const root = path.resolve("/volume");
const assets = path.join(root, "assets");

function freeOf(bytes: number) {
    statfs.mockImplementation(async () => ({ bavail: bytes / 4096, bsize: 4096 }));
}

describe("assertFreeSpace", () => {
    beforeEach(() => {
        statfs.mockReset();
        existing.clear();
        existing.add(root);
        existing.add(assets);
    });

    it("passes when the volume has room", async () => {
        freeOf(8192);

        await expect(assertFreeSpace(assets, 8192)).resolves.toBeUndefined();
    });

    it("refuses with the figures when the volume does not have room", async () => {
        freeOf(4096);

        const refusal = await assertFreeSpace(assets, 8192).catch((err: unknown) => err);

        expect(refusal).toBeInstanceOf(InsufficientSpaceError);
        expect((refusal as InstanceType<typeof InsufficientSpaceError>).shortfall).toEqual({ path: assets, freeBytes: 4096, neededBytes: 8192 });
    });

    it("measures the nearest folder that exists for one not yet created", async () => {
        freeOf(8192);

        await assertFreeSpace(path.join(assets, "new", "deeper"), 1);

        expect(statfs).toHaveBeenCalledWith(assets);
    });

    it("carries on when free space cannot be read", async () => {
        statfs.mockRejectedValue(new Error("ENOSYS"));

        await expect(assertFreeSpace(assets, Number.MAX_SAFE_INTEGER)).resolves.toBeUndefined();
    });
});
