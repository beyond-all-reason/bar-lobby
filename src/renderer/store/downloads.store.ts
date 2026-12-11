// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { DownloadInfo } from "@main/content/downloads";
import { reactive, readonly } from "vue";

// App updates only.
const state: {
    isInitialized: boolean;
    updateDownloads: DownloadInfo[];
} = reactive({
    isInitialized: false,
    updateDownloads: [],
});

export const downloadsStore = readonly(state);

export const downloadsActions = {
    setUpdateDownloads(downloads: DownloadInfo[]) {
        state.updateDownloads = downloads;
    },
    initialized() {
        state.isInitialized = true;
    },
};
