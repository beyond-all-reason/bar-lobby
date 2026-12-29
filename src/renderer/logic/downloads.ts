// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { autoUpdaterApi } from "@renderer/api/auto-updater";
import { downloadsActions, downloadsStore } from "@renderer/store/downloads.store";

export function initDownloadsLogic() {
    if (downloadsStore.isInitialized) {
        console.warn("Downloads store is already initialized. Skipping initialization.");
        return;
    }

    autoUpdaterApi.onDownloadUpdateProgress((downloadInfo) => {
        downloadsActions.setUpdateDownloads(downloadInfo ? [downloadInfo] : []);
    });

    downloadsActions.initialized();
}
