// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { ContentPresence } from "@main/content/content-state";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { settledListeners, mapAddedListeners, mapDeletedListeners, installedOnDisk, liveRows, nonLiveRows, liveBulkPut, nonLiveBulkPut, getInstalledError } = vi.hoisted(() => {
    const settledListeners: Array<(refs: ContentPresence[]) => void> = [];
    const mapAddedListeners: Array<(springName: string) => void> = [];
    const mapDeletedListeners: Array<(springName: string) => void> = [];
    const liveRows: Array<{ springName: string; isInstalled?: boolean }> = [];
    const nonLiveRows: Array<{ springName: string; isInstalled?: boolean }> = [];
    const liveBulkPut = vi.fn(async (items: Array<{ springName: string; isInstalled?: boolean }>) => {
        for (const item of items) {
            const idx = liveRows.findIndex((r) => r.springName === item.springName);
            if (idx >= 0) liveRows[idx] = item;
            else liveRows.push(item);
        }
    });
    const nonLiveBulkPut = vi.fn(async (items: Array<{ springName: string; isInstalled?: boolean }>) => {
        for (const item of items) {
            const idx = nonLiveRows.findIndex((r) => r.springName === item.springName);
            if (idx >= 0) nonLiveRows[idx] = item;
            else nonLiveRows.push(item);
        }
    });

    return {
        settledListeners,
        mapAddedListeners,
        mapDeletedListeners,
        installedOnDisk: { names: [] as string[] },
        liveRows,
        nonLiveRows,
        liveBulkPut,
        nonLiveBulkPut,
        getInstalledError: { current: null as Error | null },
    };
});

vi.mock("@renderer/api/notifications", () => ({ notificationsApi: { alert: vi.fn() } }));
vi.mock("@renderer/store/db", () => ({
    db: {
        transaction: async (_mode: string, _t1: unknown, _t2: unknown, cb: () => Promise<unknown>) => await cb(),
        maps: {
            toArray: async () => [...liveRows],
            count: async () => liveRows.length,
            where: () => ({ equals: () => ({ modify: vi.fn() }) }),
            bulkPut: liveBulkPut,
        },
        nonLiveMaps: {
            toArray: async () => [...nonLiveRows],
            count: async () => nonLiveRows.length,
            where: () => ({ equals: () => ({ modify: vi.fn() }) }),
            bulkPut: nonLiveBulkPut,
        },
    },
}));
vi.mock("@renderer/store/contents.store", () => ({
    onContentSettled: (callback: (refs: ContentPresence[]) => void) => settledListeners.push(callback),
}));
vi.stubGlobal(
    "window",
    Object.assign(window, {
        maps: {
            onMapAdded: (callback: (springName: string) => void) => mapAddedListeners.push(callback),
            onMapDeleted: (callback: (springName: string) => void) => mapDeletedListeners.push(callback),
            getInstalledMapNames: async () => {
                if (getInstalledError.current) throw getInstalledError.current;
                return installedOnDisk.names;
            },
            fetchMissingMapImages: vi.fn(),
        },
    })
);

import { initMapsStore, mapsStore, refreshMapsStore } from "@renderer/store/maps.store";

const map = (id: string, present: boolean): ContentPresence => ({ type: "map", id, present });

describe("map availability", () => {
    let settled: (refs: ContentPresence[]) => void;

    beforeEach(async () => {
        settledListeners.length = 0;
        mapAddedListeners.length = 0;
        mapDeletedListeners.length = 0;
        installedOnDisk.names = [];
        liveRows.length = 0;
        nonLiveRows.length = 0;
        liveBulkPut.mockClear();
        nonLiveBulkPut.mockClear();
        getInstalledError.current = null;
        mapsStore.isInitialized = false;
        mapsStore.availableMapNames = new Set();

        await initMapsStore();
        settled = settledListeners[0];
    });

    it("marks a downloaded map available", () => {
        settled([map("Quicksilver 1.2", true)]);

        expect(mapsStore.availableMapNames.has("Quicksilver 1.2")).toBe(true);
    });

    // A settled ref is one the queue is done with, which covers removals as much as downloads. Reading it
    // as "arrived" put deleted maps back into the list.
    it("stops listing a removed map", () => {
        settled([map("Quicksilver 1.2", true)]);

        settled([map("Quicksilver 1.2", false)]);

        expect(mapsStore.availableMapNames.has("Quicksilver 1.2")).toBe(false);
    });

    it("leaves other content types alone", () => {
        settled([{ type: "engine", id: "2025.06.21", present: true }]);

        expect(mapsStore.availableMapNames.size).toBe(0);
    });

    it("takes the watcher's word too", () => {
        mapAddedListeners.forEach((listener) => listener("Tabula 1.0"));
        expect(mapsStore.availableMapNames.has("Tabula 1.0")).toBe(true);

        mapDeletedListeners.forEach((listener) => listener("Tabula 1.0"));
        expect(mapsStore.availableMapNames.has("Tabula 1.0")).toBe(false);
    });

    it("only rewrites rows whose install state actually changed during refresh", async () => {
        liveRows.push({ springName: "AlreadyInstalled", isInstalled: true }, { springName: "NewlyInstalled", isInstalled: false });
        installedOnDisk.names = ["AlreadyInstalled", "NewlyInstalled"];

        await refreshMapsStore();

        expect(liveBulkPut).toHaveBeenCalledOnce();
        expect(liveBulkPut).toHaveBeenCalledWith([{ springName: "NewlyInstalled", isInstalled: true }]);

        liveBulkPut.mockClear();
        await refreshMapsStore();

        expect(liveBulkPut).not.toHaveBeenCalled();
    });

    it("falls back to cached IndexedDB install state when reading disk fails", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        mapsStore.isInitialized = false;
        mapsStore.availableMapNames = new Set();
        liveRows.push({ springName: "CachedMap", isInstalled: true });
        getInstalledError.current = new Error("disk unavailable");

        await initMapsStore();

        expect(mapsStore.availableMapNames.has("CachedMap")).toBe(true);
        warn.mockRestore();
    });

    it("keeps the disk's word when writing install state to IndexedDB fails", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        mapsStore.isInitialized = false;
        mapsStore.availableMapNames = new Set();
        liveRows.push({ springName: "DeletedMap", isInstalled: true });
        installedOnDisk.names = ["OnDisk"];
        liveBulkPut.mockRejectedValueOnce(new Error("quota exceeded"));

        await initMapsStore();

        expect([...mapsStore.availableMapNames]).toEqual(["OnDisk"]);
        expect(mapsStore.isInitialized).toBe(true);
        warn.mockRestore();
    });
});
