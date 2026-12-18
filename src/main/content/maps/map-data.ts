// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { MapMetadata } from "@main/content/maps/map-metadata";

export type MapData = MapMetadata &
    MapDownloadData & {
        imagesBlob?: {
            preview?: Blob;
        };
        // Only read to fill the favoriteMaps setting, which replaced it.
        isFavorite?: boolean;
    };

export type MapDownloadData = {
    springName: string;
    isInstalled?: boolean;
    isDownloading?: boolean;
};
