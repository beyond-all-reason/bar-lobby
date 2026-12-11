// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

const { signals, handle } = vi.hoisted(() => {
    type Listener = (data: unknown) => void;

    function fakeSignal() {
        const listeners: Listener[] = [];

        return {
            add: (callback: Listener) => {
                listeners.push(callback);

                return callback;
            },
            dispatch: (data?: unknown) => listeners.forEach((listener) => listener(data)),
        };
    }

    const names = [
        "contentChanged",
        "contentSettled",
        "contentRefused",
        "contentInsufficientSpace",
        "poolStart",
        "poolProgress",
        "poolComplete",
        "poolFail",
        "updateProgress",
        "updateComplete",
        "updateFail",
    ] as const;
    const signals = Object.fromEntries(names.map((name) => [name, fakeSignal()])) as Record<(typeof names)[number], ReturnType<typeof fakeSignal>>;

    return { signals, handle: vi.fn() };
});

vi.mock("@main/typed-ipc", () => ({ ipcMain: { handle } }));
vi.mock("@main/content/content-api", () => ({
    contentAPI: {
        onChanged: signals.contentChanged,
        onSettled: signals.contentSettled,
        onRefused: signals.contentRefused,
        onInsufficientSpace: signals.contentInsufficientSpace,
        missing: vi.fn(),
        state: vi.fn(),
        ensure: vi.fn(),
        remove: vi.fn(),
    },
}));
vi.mock("@main/content/game/pool-cdn", () => ({
    poolCdnDownloader: {
        onDownloadStart: signals.poolStart,
        onDownloadProgress: signals.poolProgress,
        onDownloadComplete: signals.poolComplete,
        onDownloadFail: signals.poolFail,
        preloadPoolData: vi.fn(),
    },
}));
vi.mock("@main/content/auto-updater", () => ({
    autoUpdaterAPI: { onDownloadProgress: signals.updateProgress, onDownloadComplete: signals.updateComplete, onDownloadFail: signals.updateFail },
}));

import contentService from "@main/services/content.service";

describe("content service", () => {
    const send = vi.fn();

    beforeEach(() => {
        send.mockReset();
        handle.mockReset();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        contentService.registerIpcHandlers({ send } as any);
    });

    // A removal never reports bytes, so counting it as something in progress drags the taskbar figure
    // down for as long as it is outstanding.
    it("leaves removals out of the taskbar figure", () => {
        const setProgressBar = vi.fn();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        contentService.registerProgressHandler({ setProgressBar } as any);

        signals.contentChanged.dispatch([
            { type: "map", id: "Quicksilver", status: "acquiring", currentBytes: 80, totalBytes: 100, progress: 0.8, attempts: 1 },
            { type: "map", id: "Tangerine", status: "removing", currentBytes: 0, totalBytes: 0, progress: 0, attempts: 1 },
        ]);

        expect(setProgressBar).toHaveBeenLastCalledWith(0.8);
    });

    // Same rule as the navbar figure: content leaves the change stream the moment it lands, so averaging
    // over what is left restarts from nothing every time the queue moves to its next batch.
    it("does not drop the taskbar figure at a batch handover", () => {
        const setProgressBar = vi.fn();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        contentService.registerProgressHandler({ setProgressBar } as any);

        const BATCH = 4;
        const ids = Array.from({ length: 12 }, (_, index) => `map-${index}`);
        const entry = (id: string, status: string, progress: number) => ({ type: "map", id, status, currentBytes: progress * 100, totalBytes: 100, progress, attempts: 1 });
        const at = (landed: number, fraction: number) => ids.slice(landed).map((id, index) => (index < BATCH ? entry(id, "acquiring", fraction) : entry(id, "queued", 0)));

        let highest = 0;
        for (let landed = 0; landed < ids.length; landed += BATCH) {
            for (const fraction of [0, 0.5, 1]) {
                signals.contentChanged.dispatch(at(landed, fraction));
                const current = setProgressBar.mock.calls.at(-1)?.[0] as number;
                expect(current).toBeGreaterThanOrEqual(highest);
                highest = current;
            }
        }

        expect(highest).toBeCloseTo(1);
    });

    // contentAPI keeps a failure until its ref is asked for again, so the change stream never empties
    // after a partly failed run and the figure has to go by whether anything is still moving.
    it("clears the taskbar once nothing is moving, even with a failure left over", () => {
        const setProgressBar = vi.fn();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        contentService.registerProgressHandler({ setProgressBar } as any);
        const entry = (id: string, status: string, progress: number) => ({ type: "map", id, status, currentBytes: progress * 100, totalBytes: 100, progress, attempts: 1 });

        signals.contentChanged.dispatch([entry("a", "acquiring", 0.5), entry("b", "acquiring", 0.5), entry("bad", "acquiring", 0)]);
        signals.contentChanged.dispatch([entry("bad", "failed", 0)]);

        expect(setProgressBar).toHaveBeenLastCalledWith(-1);
    });

    it("forwards content changes", () => {
        signals.contentChanged.dispatch([]);

        expect(send).toHaveBeenCalledWith("content:changed", []);
    });

    it("forwards refusals with their code", () => {
        const refused = { refusal: "content_bundled_with_install", refs: [{ type: "engine", id: "2099.12.1" }] };

        signals.contentRefused.dispatch(refused);

        expect(send).toHaveBeenCalledWith("content:refused", refused);
    });

    it("forwards a shortfall of disk space with its figures", () => {
        const shortfall = { path: "/assets", freeBytes: 1, neededBytes: 2 };

        signals.contentInsufficientSpace.dispatch(shortfall);

        expect(send).toHaveBeenCalledWith("content:insufficientSpace", shortfall);
    });

    // The renderer's download list totals content and app updates together, so an update that reports
    // nowhere leaves the list and the progress figure short of what is actually running.
    it("forwards app update progress", () => {
        const downloadInfo = { type: "update", id: "0.15.4", name: "0.15.4", currentBytes: 5, totalBytes: 10, progress: 0.5 };

        signals.updateProgress.dispatch(downloadInfo);

        expect(send).toHaveBeenCalledWith("downloads:update:progress", downloadInfo);
    });

    it("clears the update once it finishes", () => {
        signals.updateComplete.dispatch({});

        expect(send).toHaveBeenCalledWith("downloads:update:progress", null);
    });

    it("clears the update when it fails", () => {
        signals.updateFail.dispatch({});

        expect(send).toHaveBeenCalledWith("downloads:update:progress", null);
    });

    it("clears the pool prefetch once it finishes", () => {
        signals.poolComplete.dispatch({});

        expect(send).toHaveBeenCalledWith("content:poolPrefetch", null);
    });
});
