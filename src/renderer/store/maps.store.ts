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
    try {
        await refreshMapsStore();
    } catch (error) {
        console.warn("Failed to reconcile map install state from disk", error);
        const [liveMaps, nonLiveMaps] = await Promise.all([db.maps.toArray(), db.nonLiveMaps.toArray()]);
        for (const map of liveMaps) {
            if (map.isInstalled) mapsStore.availableMapNames.add(map.springName);
        }
        for (const map of nonLiveMaps) {
            if (map.isInstalled) mapsStore.availableMapNames.add(map.springName);
        }
    }

    mapsStore.isInitialized = true;
}

export async function refreshMapsStore() {
    const installedOnDisk = new Set(await window.maps.getInstalledMapNames());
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

export async function syncMapsMetadata() {
    const [liveMaps, nonLiveMaps] = await window.maps.fetchAllMaps();

    await Promise.allSettled(
        liveMaps
            .map((map) => {
                db.maps.get(map.springName).then((existingMap) => {
                    if (!existingMap) {
                        return db.maps.put(map) as Promise<unknown>;
                    } else {
                        //TODO this has a limitation. if a field change from defined to undefined it will not be updated.
                        return db.maps.update(map.springName, {
                            ...map,
                            isDownloading: false,
                        }) as Promise<unknown>;
                    }
                });
                if (map.isInstalled) {
                    mapsStore.availableMapNames.add(map.springName);
                }
            })
            .concat(
                nonLiveMaps.map((map) => {
                    db.nonLiveMaps.get(map.springName).then((existingMap) => {
                        if (!existingMap) {
                            return db.nonLiveMaps.put(map) as Promise<unknown>;
                        } else {
                            return db.nonLiveMaps.update(map.springName, {
                                ...map,
                                isDownloading: false,
                            }) as Promise<unknown>;
                        }
                    });
                    if (map.isInstalled) {
                        mapsStore.availableMapNames.add(map.springName);
                    }
                })
            )
    );

    const nonLiveMapSet = new Set(nonLiveMaps.map((map) => map.springName));
    (await db.nonLiveMaps.toArray())
        .filter((map) => !nonLiveMapSet.has(map.springName))
        .forEach((map) => {
            db.nonLiveMaps.update(map.springName, { ...map, isInstalled: false });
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
        if (!isEditionRefusal(error)) {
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
