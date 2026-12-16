// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { ContentRef } from "@main/content/content-ref";
import { RefusedContent } from "@main/content/content-state";
import { ipcCall } from "@renderer/api/ipc-call";
import type { InsufficientSpace } from "@shared/disk-space";

export const contentApi = {
    missing: (refs: ContentRef[]) => ipcCall("content:missing", () => window.content.missing(refs)),
    preloadPool: () => ipcCall("content:preloadPool", () => window.content.preloadPool()),
    onRefused: (handler: (refused: RefusedContent) => void) => window.content.onRefused(handler),
    onInsufficientSpace: (handler: (shortfall: InsufficientSpace) => void) => window.content.onInsufficientSpace(handler),
};
