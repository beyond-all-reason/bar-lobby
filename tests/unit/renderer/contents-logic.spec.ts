// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { InsufficientSpaceError } from "@shared/disk-space";
import { EditionRefusalError } from "@shared/edition";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { ensure, remove, contentDownloadFailed, contentRemovalFailed } = vi.hoisted(() => ({
    ensure: vi.fn(),
    remove: vi.fn(),
    contentDownloadFailed: vi.fn(),
    contentRemovalFailed: vi.fn(),
}));

vi.mock("@renderer/logic/ui", () => ({
    ui: {
        contentDownloadFailed,
        contentRemovalFailed,
    },
}));

vi.stubGlobal("window", Object.assign(window, { content: { ensure, remove } }));

import { ensureContent, removeContent, setPathChanging } from "@renderer/logic/contents";
import { contentsStore } from "@renderer/store/contents.store";

describe("contents logic", () => {
    let errorSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        ensure.mockReset();
        remove.mockReset();
        contentDownloadFailed.mockReset();
        contentRemovalFailed.mockReset();
        setPathChanging(false);
        errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
        errorSpy.mockRestore();
    });

    it("updates isPathChanging through logic", () => {
        expect(contentsStore.isPathChanging).toBe(false);

        setPathChanging(true);
        expect(contentsStore.isPathChanging).toBe(true);

        setPathChanging(false);
        expect(contentsStore.isPathChanging).toBe(false);
    });

    it("reports generic content download failures through ui without double-logging IPC errors", async () => {
        ensure.mockRejectedValue(new Error("network failed"));

        await ensureContent([{ type: "map", id: "Quicksilver" }]);

        expect(contentDownloadFailed).toHaveBeenCalledOnce();
        expect(errorSpy).toHaveBeenCalledOnce();
    });

    it("suppresses the generic alert when an edition refusal is wrapped by ipcCall", async () => {
        ensure.mockRejectedValueOnce(new EditionRefusalError("content_unavailable_in_edition", "map:Quicksilver"));
        await ensureContent([{ type: "map", id: "Quicksilver" }]);

        ensure.mockRejectedValueOnce(new Error(`Error invoking remote method 'content:ensure': ${new EditionRefusalError("content_unavailable_in_edition", "map:Quicksilver").toString()}`));
        await ensureContent([{ type: "map", id: "Quicksilver" }]);

        expect(contentDownloadFailed).not.toHaveBeenCalled();
    });

    it("suppresses the generic alert when insufficient disk space is wrapped by ipcCall", async () => {
        const shortfall = { path: "/tmp", freeBytes: 100, neededBytes: 1000 };
        ensure.mockRejectedValueOnce(new InsufficientSpaceError(shortfall));
        await ensureContent([{ type: "map", id: "Quicksilver" }]);

        ensure.mockRejectedValueOnce(new Error(`Error invoking remote method 'content:ensure': ${new InsufficientSpaceError(shortfall).toString()}`));
        await ensureContent([{ type: "map", id: "Quicksilver" }]);

        expect(contentDownloadFailed).not.toHaveBeenCalled();
    });

    it("reports content removal failures through ui", async () => {
        remove.mockRejectedValue(new Error("permission denied"));

        await removeContent([{ type: "map", id: "Quicksilver" }]);

        expect(contentRemovalFailed).toHaveBeenCalledOnce();
    });
});
