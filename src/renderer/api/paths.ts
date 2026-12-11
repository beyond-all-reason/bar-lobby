// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { ipcCall } from "@renderer/api/ipc-call";

export const pathsApi = {
    selectFolder: () => ipcCall("paths:selectFolder", () => window.paths.selectFolder()),
    changePath: (newPath: string) => ipcCall("paths:changePath", () => window.paths.changePath(newPath)),
    moveAndChangePath: (newPath: string) => ipcCall("paths:moveAndChangePath", () => window.paths.moveAndChangePath(newPath)),
    copyAndChangePath: (newPath: string) => ipcCall("paths:copyAndChangePath", () => window.paths.copyAndChangePath(newPath)),
    selectImages: () => ipcCall("paths:selectImages", () => window.paths.selectImages()),
    getCurrentAssetsPath: () => ipcCall("paths:getCurrentAssetsPath", () => window.paths.getCurrentAssetsPath()),
    onCopyProgress: (handler: (progress: { copied: number; total: number }) => void) => window.paths.onCopyProgress(handler),
};
