// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { type ContentRef, contentRefKey } from "@main/content/content-ref";
import { type ContentState, hasFailed } from "@main/content/content-state";
import { createSettledCounter, createSettledTracker, type SettledContent, type SettledOutcome } from "@main/content/content-progress";
import { contentApi } from "@renderer/api/content";
import { IpcCallError } from "@renderer/api/ipc-call";
import { ui } from "@renderer/logic/ui";
import { contentsActions, contentsStore } from "@renderer/store/contents.store";
import { insufficientSpaceOf } from "@shared/disk-space";
import { isEditionRefusal } from "@shared/edition";

// Edition refusals and disk-space shortfalls already trigger dedicated banners via main-process events;
// check both the error and its IpcCallError cause so in-process throws and Electron IPC strings both match.
export function isAlreadyReportedContentFailure(error: unknown): boolean {
    const cause = error instanceof IpcCallError ? error.cause : error;
    return isEditionRefusal(error) || isEditionRefusal(cause) || Boolean(insufficientSpaceOf(error) ?? insufficientSpaceOf(cause));
}

export function setPathChanging(changing: boolean) {
    contentsActions.setPathChanging(changing);
}

export async function ensureContent(refs: ContentRef[]) {
    try {
        await contentApi.ensure(refs);
    } catch (error) {
        if (!(error instanceof IpcCallError)) {
            console.error("Failed to acquire content:", refs, error);
        }
        if (!isAlreadyReportedContentFailure(error)) {
            ui.contentDownloadFailed();
        }
    }
}

export async function removeContent(refs: ContentRef[]) {
    try {
        await contentApi.remove(refs);
    } catch (error) {
        if (!(error instanceof IpcCallError)) {
            console.error("Failed to remove content:", refs, error);
        }
        ui.contentRemovalFailed();
    }
}

// Held outside init so the list can be cleared from the popover. Clearing the store's copy alone would
// last only until the next change came in. Made afresh by init.
let settledTracker = createSettledTracker();
let countSettled = createSettledCounter();

// A failure the user cleared has been dismissed, so the counter is shown only the failures still
// listed. Otherwise a dismissed failure would hold the run's tally open into the next one.
function withoutDismissedFailures(states: readonly ContentState[], finishedDownloads: SettledContent[]): ContentState[] {
    const listed = new Set(finishedDownloads.filter(({ outcome }) => outcome === "failed").map(({ state }) => contentRefKey(state)));

    return states.filter((state) => !hasFailed(state) || listed.has(contentRefKey(state)));
}

export function clearFinishedDownloads(outcome: SettledOutcome) {
    // What finished is dismissed from the figure as well as the list, so a run left with only its
    // failures reads as entirely failed.
    if (outcome === "complete") {
        countSettled.forget(contentsStore.finishedDownloads.filter((entry) => entry.outcome === "complete").map(({ state }) => contentRefKey(state)));
    }

    const finishedDownloads = settledTracker.clear(outcome);
    // Counted again against the same snapshot so a run with nothing left in it starts over now, not at
    // the next change, which would be the next run's first.
    const settledCount = countSettled(withoutDismissedFailures(contentsStore.inFlight, finishedDownloads));
    contentsActions.applyCleared(finishedDownloads, settledCount);
}

export async function initContentsLogic() {
    if (contentsStore.isInitialized) {
        return;
    }

    const initialInFlight = await contentApi.state();

    settledTracker = createSettledTracker();
    countSettled = createSettledCounter();
    // Seed the tracker with what is already in flight, so it notices that content leaving too.
    contentsActions.seed(initialInFlight, settledTracker.track(initialInFlight));

    contentApi.onChanged((state) => {
        // Tracked first: the counter goes by which failures the tracker still lists.
        const finishedDownloads = settledTracker.track(state);
        const settledCount = countSettled(withoutDismissedFailures(state, finishedDownloads));
        contentsActions.applyChanged(state, finishedDownloads, settledCount);
    });
    contentApi.onPoolPrefetch((downloadInfo) => {
        contentsActions.setPoolPrefetch(downloadInfo);
    });

    contentsActions.initialized();
}
