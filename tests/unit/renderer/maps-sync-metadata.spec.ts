// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { MapData, MapDownloadData } from "@main/content/maps/map-data";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { liveStore, nonLiveStore, liveBulkPut, nonLiveBulkPut, fetchAllMaps } = vi.hoisted(() => {
    const liveStore = new Map<string, MapData>();
    const nonLiveStore = new Map<string, MapDownloadData>();
    const liveBulkPut = vi.fn(async (items: MapData[]) => {
        for (const item of items) liveStore.set(item.springName, item);
    });
    const nonLiveBulkPut = vi.fn(async (items: MapDownloadData[]) => {
        for (const item of items) nonLiveStore.set(item.springName, item);
    });
    const fetchAllMaps = vi.fn<() => Promise<[MapData[], MapDownloadData[]]>>();

    return { liveStore, nonLiveStore, liveBulkPut, nonLiveBulkPut, fetchAllMaps };
});

vi.mock("@renderer/api/notifications", () => ({ notificationsApi: { alert: vi.fn() } }));
vi.mock("@renderer/store/contents.store", () => ({ onContentSettled: vi.fn() }));
vi.mock("@renderer/store/db", () => ({
    db: {
        transaction: async (_mode: string, _t1: unknown, _t2: unknown, cb: () => Promise<unknown>) => await cb(),
        maps: {
            bulkGet: async (keys: string[]) => keys.map((key) => liveStore.get(key)),
            bulkPut: liveBulkPut,
            toArray: async () => [...liveStore.values()],
        },
        nonLiveMaps: {
            toArray: async () => [...nonLiveStore.values()],
            bulkPut: nonLiveBulkPut,
        },
    },
}));

vi.stubGlobal(
    "window",
    Object.assign(window, {
        maps: {
            fetchAllMaps,
        },
    })
);

import { mapsStore, syncMapsMetadata } from "@renderer/store/maps.store";

function makeMap(springName: string, overrides: Partial<MapData> = {}): MapData {
    return {
        author: "Mapper",
        certified: true,
        displayName: springName,
        filename: `${springName}.sd7`,
        images: { preview: `https://example.test/${springName}.webp` },
        mapHeight: 16,
        mapLists: ["live"],
        mapWidth: 16,
        playerCountMax: 16,
        playerCountMin: 2,
        springName,
        startboxesSet: [],
        tags: ["8v8"],
        terrain: ["grassy"],
        windMax: 20,
        windMin: 5,
        isInstalled: false,
        ...overrides,
    };
}

describe("syncMapsMetadata", () => {
    beforeEach(() => {
        liveStore.clear();
        nonLiveStore.clear();
        liveBulkPut.mockClear();
        nonLiveBulkPut.mockClear();
        fetchAllMaps.mockReset();
        mapsStore.availableMapNames = new Set();
    });

    it("inserts new maps in a single awaited batch", async () => {
        const maps = [makeMap("Alpha v1", { isInstalled: true }), makeMap("Beta v1")];
        fetchAllMaps.mockResolvedValue([maps, []]);

        await syncMapsMetadata();

        expect(liveBulkPut).toHaveBeenCalledOnce();
        expect(liveStore.size).toBe(2);
        expect(liveStore.get("Alpha v1")?.isDownloading).toBe(false);
        expect(mapsStore.availableMapNames.has("Alpha v1")).toBe(true);
    });

    it("skips rewriting unchanged maps on subsequent launches", async () => {
        const preview = new Blob(["img"]);
        liveStore.set("Alpha v1", makeMap("Alpha v1", { isInstalled: true, isDownloading: false, isFavorite: true, imagesBlob: { preview } }));
        fetchAllMaps.mockResolvedValue([[makeMap("Alpha v1", { isInstalled: true })], []]);

        await syncMapsMetadata();

        expect(liveBulkPut).not.toHaveBeenCalled();
        expect(liveStore.get("Alpha v1")?.imagesBlob?.preview).toBe(preview);
        expect(liveStore.get("Alpha v1")?.isFavorite).toBe(true);
    });

    it("preserves imagesBlob and isFavorite when remote metadata changes", async () => {
        const preview = new Blob(["img"]);
        liveStore.set("Alpha v1", makeMap("Alpha v1", { displayName: "Old Name", isDownloading: false, isFavorite: true, imagesBlob: { preview } }));
        fetchAllMaps.mockResolvedValue([[makeMap("Alpha v1", { displayName: "New Name" })], []]);

        await syncMapsMetadata();

        expect(liveBulkPut).toHaveBeenCalledOnce();
        const updated = liveStore.get("Alpha v1");
        expect(updated?.displayName).toBe("New Name");
        expect(updated?.isFavorite).toBe(true);
        expect(updated?.imagesBlob?.preview).toBe(preview);
        expect(updated?.isDownloading).toBe(false);
    });

    it("marks removed non-live maps as not installed inside the awaited transaction", async () => {
        nonLiveStore.set("CustomOld", { springName: "CustomOld", isInstalled: true, isDownloading: false });
        fetchAllMaps.mockResolvedValue([[], [{ springName: "CustomNew", isInstalled: true, isDownloading: false }]]);

        await syncMapsMetadata();

        expect(nonLiveBulkPut).toHaveBeenCalledOnce();
        expect(nonLiveStore.get("CustomOld")?.isInstalled).toBe(false);
        expect(nonLiveStore.get("CustomNew")?.isInstalled).toBe(true);
    });
});
