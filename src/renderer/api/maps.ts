// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { ipcCall } from "@renderer/api/ipc-call";

export const mapsApi = {
    downloadMaps: (springNames: string[]) => ipcCall("maps:downloadMaps", () => window.maps.downloadMaps(springNames)),
    getInstalledMapNames: () => ipcCall("maps:getInstalledMapNames", () => window.maps.getInstalledMapNames()),
    fetchAllMaps: () => ipcCall("maps:online:fetchAllMaps", () => window.maps.fetchAllMaps()),
    fetchMapImages: (imageSource: string) => ipcCall("maps:online:fetchMapImages", () => window.maps.fetchMapImages(imageSource)),
    onMapAdded: (handler: (springName: string) => void) => window.maps.onMapAdded(handler),
    onMapDeleted: (handler: (springName: string) => void) => window.maps.onMapDeleted(handler),
};
