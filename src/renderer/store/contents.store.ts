// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { ContentRef } from "@main/content/content-ref";
import type { ContentProgress, ContentState } from "@main/content/content-state";
import type { SettledContent } from "@main/content/content-progress";
import { reactive, readonly } from "vue";

const state: {
    isInitialized: boolean;
    inFlight: ContentState[];
    // Bumped on every change so anything deriving from installed content can re-ask. The main process
    // only pushes what is in flight, not what is installed, so presence has to be queried.
    revision: number;
    // Relocating the assets directory moves the files content lives in, so acquiring anything while
    // that runs has nowhere stable to land.
    isPathChanging: boolean;
    // Warming the pool is not tied to any one piece of content, so it is not part of inFlight.
    poolPrefetch: ContentProgress | null;
    // Content that landed this run, counted on both sides of the fraction so it does not drop as content
    // leaves inFlight. Held while a failure is unretried and not dismissed, so the share it takes up stays put.
    settledCount: number;
    // Downloads this session is done with and how each ended, so what finished can be named and not
    // just counted. Kept after the queue drains, unlike settledCount's run.
    finishedDownloads: SettledContent[];
} = reactive({
    isInitialized: false,
    inFlight: [],
    revision: 0,
    isPathChanging: false,
    poolPrefetch: null,
    settledCount: 0,
    finishedDownloads: [],
});

export const contentsStore = readonly(state);

export function contentRefs(content: { engines?: readonly string[]; games?: readonly string[]; maps?: readonly string[] }): ContentRef[] {
    return [
        ...(content.engines ?? []).map((id) => ({ type: "engine" as const, id })),
        ...(content.games ?? []).map((id) => ({ type: "game" as const, id })),
        ...(content.maps ?? []).map((id) => ({ type: "map" as const, id })),
    ];
}

export function inFlightFor(refs: ContentRef[]) {
    return state.inFlight.filter((entry) => refs.some((ref) => ref.type === entry.type && ref.id === entry.id));
}

export const contentsActions = {
    seed(inFlight: ContentState[], finishedDownloads: SettledContent[]) {
        state.inFlight = inFlight;
        state.finishedDownloads = finishedDownloads;
    },
    applyChanged(inFlight: ContentState[], finishedDownloads: SettledContent[], settledCount: number) {
        state.finishedDownloads = finishedDownloads;
        state.settledCount = settledCount;
        state.inFlight = inFlight;
        state.revision++;
    },
    applyCleared(finishedDownloads: SettledContent[], settledCount: number) {
        state.finishedDownloads = finishedDownloads;
        state.settledCount = settledCount;
    },
    setPoolPrefetch(downloadInfo: ContentProgress | null) {
        state.poolPrefetch = downloadInfo;
    },
    setPathChanging(changing: boolean) {
        state.isPathChanging = changing;
    },
    initialized() {
        state.isInitialized = true;
    },
};
