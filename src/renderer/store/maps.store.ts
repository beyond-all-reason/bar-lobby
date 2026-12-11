// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { reactive } from "vue";
import type { MapData, MapDownloadData } from "@main/content/maps/map-data";
import { db } from "@renderer/store/db";
import { EntityTable } from "dexie";
import { notificationsApi } from "@renderer/api/notifications";
import { onContentSettled } from "@renderer/store/contents.store";
import { canAcquireInEdition, isEditionRefusal } from "@shared/edition";
import { insufficientSpaceOf } from "@shared/disk-space";
import { infosStore } from "@renderer/store/infos.store";

export const mapsStore: {
    isInitialized: boolean;
    availableMapNames: Set<string>;
} = reactive({
    isInitialized: false,
    availableMapNames: new Set(),
});

export async function getRandomMap() {
    const maps = canAcquireInEdition(infosStore.features, "map") ? db.maps.toCollection() : db.maps.filter((map) => !!map.isInstalled);
    const mapCount = await maps.clone().count();
    if (mapCount === 0) throw new Error("No maps available");
    const randomIndex = Math.floor(Math.random() * mapCount);
    const map = await maps.offset(randomIndex).first();
    return map;
}

export async function initMapsStore() {
    return init();
}

async function init() {
    if (mapsStore.isInitialized) {
        console.warn("Maps store is already initialized. Skipping initialization.");
        return;
    }
    window.maps.onMapAdded((springName: string) => {
        console.debug("Received map added event", springName);
        mapsStore.availableMapNames.add(springName);
        db.maps.where("springName").equals(springName).modify({ isInstalled: true });
        db.nonLiveMaps.where("springName").equals(springName).modify({ isInstalled: true });
    });
    window.maps.onMapDeleted((springName: string) => {
        console.debug("Received map deleted event", springName);
        mapsStore.availableMapNames.delete(springName);
        db.maps.where("springName").equals(springName).modify({ isInstalled: false });
        db.nonLiveMaps.where("springName").equals(springName).modify({ isInstalled: false });
    });
    // Chokidar takes 1-2 seconds longer than this to notice the file, so both paths are wired up and
    // whichever arrives first wins.
    onContentSettled((refs) => {
        for (const ref of refs) {
            if (ref.type !== "map") {
                continue;
            }

            if (ref.present) {
                mapsStore.availableMapNames.add(ref.id);
            } else {
                mapsStore.availableMapNames.delete(ref.id);
            }
        }
    });
    let installedOnDisk: string[] | undefined;
    try {
        installedOnDisk = await window.maps.getInstalledMapNames();
    } catch (error) {
        console.warn("Failed to read installed maps from disk, using cached install state", error);
        const [liveMaps, nonLiveMaps] = await Promise.all([db.maps.toArray(), db.nonLiveMaps.toArray()]);
        for (const map of liveMaps) {
            if (map.isInstalled) mapsStore.availableMapNames.add(map.springName);
        }
        for (const map of nonLiveMaps) {
            if (map.isInstalled) mapsStore.availableMapNames.add(map.springName);
        }
    }

    // The disk is the truth once read: a failed write leaves the db stale, not the store.
    if (installedOnDisk) {
        try {
            await applyInstalledMapNames(installedOnDisk);
        } catch (error) {
            console.warn("Failed to reconcile map install state from disk", error);
        }
    }

    mapsStore.isInitialized = true;
}

export async function refreshMapsStore() {
    await applyInstalledMapNames(await window.maps.getInstalledMapNames());
}

async function applyInstalledMapNames(names: string[]) {
    const installedOnDisk = new Set(names);
    mapsStore.availableMapNames = installedOnDisk;
    await db.transaction("rw", db.maps, db.nonLiveMaps, async () => {
        const [liveMaps, nonLiveMaps] = await Promise.all([db.maps.toArray(), db.nonLiveMaps.toArray()]);

        const changedLive = liveMaps
            .filter((map) => Boolean(map.isInstalled) !== installedOnDisk.has(map.springName))
            .map((map) => ({
                ...map,
                isInstalled: installedOnDisk.has(map.springName),
            }));
        if (changedLive.length > 0) {
            await db.maps.bulkPut(changedLive);
        }

        const changedNonLive = nonLiveMaps
            .filter((map) => Boolean(map.isInstalled) !== installedOnDisk.has(map.springName))
            .map((map) => ({
                ...map,
                isInstalled: installedOnDisk.has(map.springName),
            }));
        if (changedNonLive.length > 0) {
            await db.nonLiveMaps.bulkPut(changedNonLive);
        }
    });
}

function isDeepEqual(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true;
    if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
    if (Array.isArray(a) || Array.isArray(b)) {
        if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
        return a.every((item, i) => isDeepEqual(item, b[i]));
    }
    const aObj = a as Record<string, unknown>;
    const bObj = b as Record<string, unknown>;
    const aKeys = Object.keys(aObj).filter((k) => aObj[k] !== undefined);
    const bKeys = Object.keys(bObj).filter((k) => bObj[k] !== undefined);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((key) => Object.prototype.hasOwnProperty.call(bObj, key) && isDeepEqual(aObj[key], bObj[key]));
}

function remoteMapFields(map: MapData): Record<string, unknown> {
    const rest: Record<string, unknown> = { ...map, isDownloading: false };
    delete rest.imagesBlob;
    delete rest.isFavorite;
    return rest;
}

export async function syncMapsMetadata() {
    const [liveMaps, nonLiveMaps] = await window.maps.fetchAllMaps();

    for (const map of liveMaps) {
        if (map.isInstalled) {
            mapsStore.availableMapNames.add(map.springName);
        }
    }
    for (const map of nonLiveMaps) {
        if (map.isInstalled) {
            mapsStore.availableMapNames.add(map.springName);
        }
    }

    await db.transaction("rw", db.maps, db.nonLiveMaps, async () => {
        const existingLiveMaps = await db.maps.bulkGet(liveMaps.map((map) => map.springName));
        const liveToWrite: MapData[] = [];

        for (let i = 0; i < liveMaps.length; i++) {
            const incoming = liveMaps[i];
            const existing = existingLiveMaps[i];
            if (!existing) {
                liveToWrite.push({ ...incoming, isDownloading: false });
            } else if (existing.isDownloading !== false || !isDeepEqual(remoteMapFields(existing), remoteMapFields(incoming))) {
                const { imagesBlob, isFavorite } = existing;
                liveToWrite.push({
                    ...incoming,
                    ...(imagesBlob !== undefined ? { imagesBlob } : {}),
                    ...(isFavorite !== undefined ? { isFavorite } : {}),
                    isDownloading: false,
                });
            }
        }

        if (liveToWrite.length > 0) {
            await db.maps.bulkPut(liveToWrite);
        }

        const existingNonLive = await db.nonLiveMaps.toArray();
        const existingNonLiveByName = new Map(existingNonLive.map((map) => [map.springName, map]));
        const incomingNonLiveNames = new Set(nonLiveMaps.map((map) => map.springName));
        const nonLiveToWrite: MapDownloadData[] = [];

        for (const incoming of nonLiveMaps) {
            const existing = existingNonLiveByName.get(incoming.springName);
            if (!existing) {
                nonLiveToWrite.push({ ...incoming, isDownloading: false });
            } else if (existing.isInstalled !== incoming.isInstalled || existing.isDownloading !== false) {
                nonLiveToWrite.push({ ...existing, ...incoming, isDownloading: false });
            }
        }

        for (const existing of existingNonLive) {
            if (!incomingNonLiveNames.has(existing.springName) && existing.isInstalled !== false) {
                nonLiveToWrite.push({ ...existing, isInstalled: false });
            }
        }

        if (nonLiveToWrite.length > 0) {
            await db.nonLiveMaps.bulkPut(nonLiveToWrite);
        }
    });
}

//TODO We need to support updating map images when reference in map metadata changes.
export async function fetchMissingMapImages() {
    const maps = await db.maps.toArray();
    const missingImages = maps.filter((map) => !map.imagesBlob?.preview);
    return await Promise.allSettled(missingImages.map(fetchMapImages));
}

async function fetchMapImages(map: MapData) {
    if (map.imagesBlob?.preview) return;
    const arrayBuffer = await window.maps.fetchMapImages(map.images?.preview);
    if (!arrayBuffer) {
        console.error("Failed to fetch map images", map.springName);
        return;
    }
    await db.maps.update(map.springName, {
        imagesBlob: { preview: new Blob([arrayBuffer], { type: "image/webp" }) },
    });
    console.debug("Updated map images ", map.springName);
}

// To be moved into the stores/api/logic/ui/views split (https://github.com/beyond-all-reason/bar-lobby/issues/727),
// so only the batch's bookkeeping is fixed here, nothing deeper.
export function downloadMap(springName: string) {
    return downloadMaps([springName]);
}

export async function downloadMaps(springNames: string[]) {
    const delegates = new Map<string, EntityTable<MapData, "springName"> | EntityTable<MapDownloadData, "springName">>();

    for (const springName of springNames) {
        if (await db.maps.get(springName)) {
            delegates.set(springName, db.maps);
            continue;
        }

        delegates.set(springName, db.nonLiveMaps);
        if (!(await db.nonLiveMaps.get(springName))) {
            await db.nonLiveMaps.put({
                springName: springName,
                isDownloading: false,
                isInstalled: false,
            } satisfies MapDownloadData);
        }
    }

    await Promise.all([...delegates].map(([springName, delegate]) => delegate.update(springName, { isDownloading: true })));
    try {
        await window.maps.downloadMaps(springNames);
    } catch (error) {
        console.error("Failed to download maps:", springNames, error);
        if (!isEditionRefusal(error) && !insufficientSpaceOf(error)) {
            notificationsApi.alert({
                text: "Map download failed.",
                severity: "error",
            });
        }
    }

    // Each map in the batch is acquired on its own, so one failing leaves the others installed: stamp each by what
    // is on disk now rather than by whether the whole batch succeeded.
    const installed = await window.maps.getInstalledMapNames().then(
        (names) => new Set(names),
        (error) => {
            console.error("Failed to check downloaded maps:", springNames, error);
            return undefined;
        }
    );
    await Promise.all(
        [...delegates].map(([springName, delegate]) => delegate.update(springName, installed ? { isDownloading: false, isInstalled: installed.has(springName) } : { isDownloading: false }))
    );
}
