// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

const { edition, handlers, fsPromises, setAssetsPath, updateSettings, reinit, assertFreeSpace } = vi.hoisted(() => ({
    // Swapped wholesale by each test.
    edition: { name: "standalone", features: {} as Record<string, boolean> },
    handlers: new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>(),
    fsPromises: {
        readdir: vi.fn<(dir: string, options?: unknown) => Promise<{ name: string; isDirectory: () => boolean; isFile: () => boolean; isSymbolicLink: () => boolean }[]>>(async () => []),
        stat: vi.fn<(target: string) => Promise<{ size: number }>>(async () => ({ size: 0 })),
        mkdir: vi.fn(async () => undefined),
        copyFile: vi.fn(async () => undefined),
        symlink: vi.fn(async () => undefined),
        readlink: vi.fn(async () => ""),
        rm: vi.fn(async () => undefined),
    },
    setAssetsPath: vi.fn(),
    updateSettings: vi.fn(async () => undefined),
    reinit: vi.fn(async () => undefined),
    assertFreeSpace: vi.fn<(directory: string, neededBytes: number) => Promise<void>>(async () => undefined),
}));

vi.mock("electron", () => ({ BrowserWindow: { fromWebContents: () => null }, dialog: {} }));
vi.mock("fs", () => ({ default: { promises: fsPromises } }));
vi.mock("@main/typed-ipc", () => ({
    ipcMain: {
        handle: (channel: string, listener: (event: unknown, ...args: unknown[]) => Promise<unknown>) => handlers.set(channel, listener),
    },
}));
// app.ts calls app.setPath at module scope, so it can't be imported in a test.
vi.mock("@main/config/app", () => ({ setAssetsPath, getAssetsPath: () => "/install/assets", STATE_PATH: "/state" }));
vi.mock("@main/config/edition", () => ({
    get EDITION() {
        return edition.name;
    },
    EDITION_FEATURES: edition.features,
}));
vi.mock("@main/services/settings.service", () => ({ settingsService: { updateSettings } }));
vi.mock("@main/content/content-api", () => ({ contentAPI: { reinit } }));
vi.mock("@main/utils/disk-space", () => ({ assertFreeSpace }));

const { editionFeatures } = await vi.importActual<typeof import("@shared/edition")>("@shared/edition");
const { pathsService } = await import("@main/services/paths.service");
const { InsufficientSpaceError } = await import("@shared/disk-space");

pathsService.registerIpcHandlers({ send: vi.fn() } as never);

function invoke(channel: string, ...args: unknown[]) {
    const handler = handlers.get(channel);
    if (!handler) throw new Error(`No handler registered for ${channel}`);

    return handler({}, ...args);
}

function asEdition(name: "standalone" | "steam") {
    edition.name = name;
    Object.assign(edition.features, editionFeatures(name));
}

const touchedDisk = () => Object.values(fsPromises).some((fn) => fn.mock.calls.length > 0);

describe("pathsService", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        asEdition("standalone");
    });

    describe("on an edition with a fixed assets directory", () => {
        beforeEach(() => asEdition("steam"));

        it.each(["paths:changePath", "paths:copyAndChangePath", "paths:moveAndChangePath"])("refuses %s before touching anything", async (channel) => {
            await expect(invoke(channel, "/elsewhere")).rejects.toThrow("cannot be changed in the steam edition");

            expect(touchedDisk()).toBe(false);
            expect(updateSettings).not.toHaveBeenCalled();
            expect(setAssetsPath).not.toHaveBeenCalled();
            expect(reinit).not.toHaveBeenCalled();
        });

        it("still reports where the assets are", async () => {
            expect(await invoke("paths:getCurrentAssetsPath")).toBe("/install/assets");
        });
    });

    describe("copying the assets to a new location", () => {
        const file = (name: string) => ({ name, isDirectory: () => false, isFile: () => true, isSymbolicLink: () => false });
        const sizes: Record<string, number> = { "a.sd7": 300, "b.sdz": 700 };

        beforeEach(() => {
            fsPromises.readdir.mockImplementation(async (dir: string) => (dir === "/install/assets" ? [file("a.sd7"), file("b.sdz")] : []));
            fsPromises.stat.mockImplementation(async (target: string) => ({ size: sizes[target.split(/[\\/]/).pop()!] ?? 0 }));
        });

        it.each(["paths:copyAndChangePath", "paths:moveAndChangePath"])("%s asks the destination for room for everything it will copy", async (channel) => {
            await invoke(channel, "/elsewhere");

            expect(assertFreeSpace).toHaveBeenCalledWith("/elsewhere", 1000);
        });

        it.each(["paths:copyAndChangePath", "paths:moveAndChangePath"])("%s refuses before copying anything when the destination is short", async (channel) => {
            assertFreeSpace.mockRejectedValueOnce(new InsufficientSpaceError({ path: "/elsewhere", freeBytes: 10, neededBytes: 1000 }));

            await expect(invoke(channel, "/elsewhere")).rejects.toThrow(InsufficientSpaceError);

            expect(fsPromises.mkdir).not.toHaveBeenCalled();
            expect(fsPromises.copyFile).not.toHaveBeenCalled();
            expect(fsPromises.rm).not.toHaveBeenCalled();
            expect(updateSettings).not.toHaveBeenCalled();
        });
    });

    it("changes the assets path on the standalone edition", async () => {
        await invoke("paths:changePath", "/elsewhere");

        expect(updateSettings).toHaveBeenCalledWith({ assetsPath: "/elsewhere" });
        expect(setAssetsPath).toHaveBeenCalledWith("/elsewhere");
        expect(reinit).toHaveBeenCalledOnce();
    });
});
