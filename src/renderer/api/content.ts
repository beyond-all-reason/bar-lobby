// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { ContentRef } from "@main/content/content-ref";
import type { ContentPresence, ContentState, RefusedContent } from "@main/content/content-state";
import type { DownloadInfo } from "@main/content/downloads";
import { ipcCall } from "@renderer/api/ipc-call";
import type { InsufficientSpace } from "@shared/disk-space";

export const contentApi = {
    missing: (refs: ContentRef[]) => ipcCall("content:missing", () => window.content.missing(refs)),
    state: () => ipcCall("content:state", () => window.content.state()),
    ensure: (refs: ContentRef[]) => ipcCall("content:ensure", () => window.content.ensure(refs)),
    remove: (refs: ContentRef[]) => ipcCall("content:remove", () => window.content.remove(refs)),
    preloadPool: () => ipcCall("content:preloadPool", () => window.content.preloadPool()),
    onChanged: (handler: (state: ContentState[]) => void) => window.content.onChanged(handler),
    onSettled: (handler: (refs: ContentPresence[]) => void) => window.content.onSettled(handler),
    onRefused: (handler: (refused: RefusedContent) => void) => window.content.onRefused(handler),
    onInsufficientSpace: (handler: (shortfall: InsufficientSpace) => void) => window.content.onInsufficientSpace(handler),
    onPoolPrefetch: (handler: (downloadInfo: DownloadInfo | null) => void) => window.content.onPoolPrefetch(handler),
};
