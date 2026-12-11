// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { state, getConfigVars, getEngineReleaseInfo, extract7z } = vi.hoisted(() => ({
    state: { dir: "" },
    getConfigVars: vi.fn<(version: string) => Promise<undefined>>(async () => undefined),
    getEngineReleaseInfo: vi.fn(),
    extract7z: vi.fn<(archivePath: string, destinationPath: string) => Promise<void>>(async () => undefined),
}));

vi.mock("electron", () => ({ net: { fetch: (...args: Parameters<typeof fetch>) => fetch(...args) } }));
vi.mock("@main/utils/logger", () => ({ logger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }));
vi.mock("@main/config/app", () => ({ getEnginePath: () => state.dir }));
vi.mock("@main/config/install-defaults", () => ({ getDefaultEngineVersion: () => "2026.07.04" }));
vi.mock("@main/game/engine-config/config-vars", () => ({ getConfigVars, relistConfigVars: vi.fn(async () => undefined) }));
vi.mock("@main/config/content-sources", () => ({ getEngineReleaseInfo }));
vi.mock("@main/utils/extract-7z", () => ({ extract7z }));

import { EngineProvider } from "@main/content/engine/engine-provider";

beforeEach(async () => {
    state.dir = await fs.mkdtemp(path.join(os.tmpdir(), "bar-engines-"));
    getConfigVars.mockClear();
    getEngineReleaseInfo.mockReset();
    extract7z.mockReset().mockResolvedValue(undefined);
});

afterEach(async () => {
    await fs.rm(state.dir, { recursive: true, force: true });
});

const install = (version: string) => fs.mkdir(path.join(state.dir, version, "AI", "Skirmish"), { recursive: true });

describe("EngineProvider init", () => {
    // A locked campaign engine is played as well as the default, and a Steam depot installs both without the
    // client downloading either.
    it("lists the config variables of every installed engine ahead of time", async () => {
        await install("2026.07.04");
        await install("2025.06.21");

        await new EngineProvider().init();

        expect(getConfigVars.mock.calls.map(([version]) => version).sort()).toEqual(["2025.06.21", "2026.07.04"]);
    });

    it("lists nothing for a default engine that isn't installed", async () => {
        await new EngineProvider().init();

        expect(getConfigVars).not.toHaveBeenCalled();
    });

    it("parses nested AIInfo.lua and AIOptions.lua definitions for installed engines", async () => {
        const aiDir = path.join(state.dir, "2026.07.04", "AI", "Skirmish", "TestAI", "0.1");
        await fs.mkdir(aiDir, { recursive: true });
        await fs.writeFile(
            path.join(aiDir, "AIInfo.lua"),
            `return {
                { key = "shortName", value = "TestAI" },
                { key = "name", value = "Test AI" },
                { key = "description", value = "A test AI" },
                { key = "version", value = "0.1" },
            }`
        );
        await fs.writeFile(
            path.join(aiDir, "AIOptions.lua"),
            `return {
                { key = "difficulty", name = "Difficulty", desc = "AI difficulty", type = "number", def = 1, min = 1, max = 3, step = 1 },
            }`
        );

        const provider = await new EngineProvider().init();
        const engine = provider.availableVersions.get("2026.07.04");

        expect(engine?.ais).toHaveLength(1);
        expect(engine?.ais[0]).toMatchObject({
            shortName: "TestAI",
            name: "Test AI",
            description: "A test AI",
            version: "0.1",
        });
    });

    it("reads AIInfo.lua and AIOptions.lua from the same version directory", async () => {
        const aiRoot = path.join(state.dir, "2026.07.04", "AI", "Skirmish", "TestAI");
        await fs.mkdir(path.join(aiRoot, "0.1"), { recursive: true });
        await fs.mkdir(path.join(aiRoot, "0.2"), { recursive: true });
        await fs.writeFile(path.join(aiRoot, "0.1", "AIInfo.lua"), `return { { key = "version", value = "0.1" } }`);
        await fs.writeFile(path.join(aiRoot, "0.2", "AIInfo.lua"), `return { { key = "version", value = "0.2" } }`);
        await fs.writeFile(path.join(aiRoot, "0.2", "AIOptions.lua"), `return { { key = "difficulty", name = "Difficulty", type = "number", def = 1, min = 1, max = 3, step = 1 } }`);

        const provider = await new EngineProvider().init();
        const ai = provider.availableVersions.get("2026.07.04")?.ais[0];

        expect(ai?.version).toBe("0.2");
        expect(JSON.stringify(ai?.options)).toContain("difficulty");
    });
});

describe("EngineProvider downloadEngine", () => {
    it("streams the archive to disk while reporting progress and extracts it", async () => {
        const chunkA = new Uint8Array([1, 2, 3, 4]);
        const chunkB = new Uint8Array([5, 6, 7]);
        const totalSize = chunkA.byteLength + chunkB.byteLength;
        getEngineReleaseInfo.mockResolvedValue({
            filename: "engine.7z",
            size: totalSize,
            mirrors: ["https://example.invalid/engine.7z"],
        });

        let downloadedBytes: Buffer | undefined;
        extract7z.mockImplementationOnce(async (archivePath, destinationPath) => {
            downloadedBytes = await fs.readFile(archivePath);
            await fs.mkdir(path.join(destinationPath, "AI", "Skirmish"), { recursive: true });
        });

        const body = new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(chunkA);
                controller.enqueue(chunkB);
                controller.close();
            },
        });
        vi.stubGlobal(
            "fetch",
            vi.fn<typeof fetch>().mockResolvedValue(
                new Response(body, {
                    status: 200,
                    headers: { "content-length": String(totalSize) },
                })
            )
        );

        try {
            const provider = new EngineProvider();
            const progressUpdates: Array<{ currentBytes: number; totalBytes: number; phase?: string }> = [];
            provider.onDownloadProgress.add((info) => {
                progressUpdates.push({ currentBytes: info.currentBytes, totalBytes: info.totalBytes, phase: info.phase });
            });

            await provider.downloadEngine("2026.09.03");

            expect(downloadedBytes).toEqual(Buffer.from([1, 2, 3, 4, 5, 6, 7]));
            expect(progressUpdates).toEqual([
                { currentBytes: 4, totalBytes: 7, phase: undefined },
                { currentBytes: 7, totalBytes: 7, phase: undefined },
                { currentBytes: 7, totalBytes: 7, phase: "extracting" },
            ]);
            await expect(fs.access(path.join(state.dir, "engine.7z"))).rejects.toThrow();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("throttles progress updates and always reports the final byte count", async () => {
        const chunkCount = 100;
        getEngineReleaseInfo.mockResolvedValue({
            filename: "engine.7z",
            size: chunkCount,
            mirrors: ["https://example.invalid/engine.7z"],
        });
        extract7z.mockImplementationOnce(async (_archivePath, destinationPath) => {
            await fs.mkdir(path.join(destinationPath, "AI", "Skirmish"), { recursive: true });
        });
        const body = new ReadableStream<Uint8Array>({
            start(controller) {
                for (let i = 0; i < chunkCount; i++) {
                    controller.enqueue(new Uint8Array([i]));
                }
                controller.close();
            },
        });
        vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(body, { status: 200 })));
        const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);

        try {
            const provider = new EngineProvider();
            const progressUpdates: Array<{ currentBytes: number; phase?: string }> = [];
            provider.onDownloadProgress.add((info) => {
                progressUpdates.push({ currentBytes: info.currentBytes, phase: info.phase });
            });

            await provider.downloadEngine("2026.09.03");

            expect(progressUpdates).toEqual([
                { currentBytes: 1, phase: undefined },
                { currentBytes: chunkCount, phase: undefined },
                { currentBytes: chunkCount, phase: "extracting" },
            ]);
        } finally {
            now.mockRestore();
            vi.unstubAllGlobals();
        }
    });

    it("fails cleanly on non-OK HTTP responses without writing an archive", async () => {
        getEngineReleaseInfo.mockResolvedValue({
            filename: "engine.7z",
            size: 100,
            mirrors: ["https://example.invalid/engine.7z"],
        });
        vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 404, statusText: "Not Found" })));

        try {
            const provider = new EngineProvider();
            await expect(provider.downloadEngine("2026.09.03")).rejects.toThrow("HTTP 404 Not Found");
            await expect(fs.access(path.join(state.dir, "engine.7z"))).rejects.toThrow();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("removes partial archive files when the download stream errors", async () => {
        getEngineReleaseInfo.mockResolvedValue({
            filename: "engine.7z",
            size: 100,
            mirrors: ["https://example.invalid/engine.7z"],
        });
        const body = new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(new Uint8Array([1, 2, 3]));
                controller.error(new Error("connection reset"));
            },
        });
        vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(body, { status: 200 })));

        try {
            const provider = new EngineProvider();
            await expect(provider.downloadEngine("2026.09.03")).rejects.toThrow("connection reset");
            await expect(fs.access(path.join(state.dir, "engine.7z"))).rejects.toThrow();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("falls back to the next mirror when one fails, keeping only the successful download", async () => {
        getEngineReleaseInfo.mockResolvedValue({
            filename: "engine.7z",
            size: 3,
            mirrors: ["https://down.invalid/engine.7z", "https://reset.invalid/engine.7z", "https://up.invalid/engine.7z"],
        });
        let downloadedBytes: Buffer | undefined;
        extract7z.mockImplementationOnce(async (archivePath, destinationPath) => {
            downloadedBytes = await fs.readFile(archivePath);
            await fs.mkdir(path.join(destinationPath, "AI", "Skirmish"), { recursive: true });
        });
        const resetBody = new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(new Uint8Array([9, 9, 9, 9, 9]));
                controller.error(new Error("connection reset"));
            },
        });
        const fetchMock = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(new Response(null, { status: 503, statusText: "Service Unavailable" }))
            .mockResolvedValueOnce(new Response(resetBody, { status: 200 }))
            .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);

        try {
            const provider = new EngineProvider();
            const progressUpdates: number[] = [];
            provider.onDownloadProgress.add((info) => progressUpdates.push(info.currentBytes));

            await expect(provider.downloadEngine("2026.09.03")).resolves.toBe("2026.09.03");

            expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["https://down.invalid/engine.7z", "https://reset.invalid/engine.7z", "https://up.invalid/engine.7z"]);
            expect(downloadedBytes).toEqual(Buffer.from([1, 2, 3]));
            expect(progressUpdates.at(-1)).toBe(3);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("reports every mirror's failure when none of them work", async () => {
        getEngineReleaseInfo.mockResolvedValue({
            filename: "engine.7z",
            size: 3,
            mirrors: ["https://a.invalid/engine.7z", "https://b.invalid/engine.7z"],
        });
        vi.stubGlobal(
            "fetch",
            vi
                .fn<typeof fetch>()
                .mockResolvedValueOnce(new Response(null, { status: 503, statusText: "Service Unavailable" }))
                .mockResolvedValueOnce(new Response(null, { status: 404, statusText: "Not Found" }))
        );

        try {
            const provider = new EngineProvider();
            const error = await provider.downloadEngine("2026.09.03").catch((err: unknown) => err);

            expect(error).toBeInstanceOf(Error);
            expect((error as Error).message).toContain("https://a.invalid/engine.7z: HTTP 503 Service Unavailable");
            expect((error as Error).message).toContain("https://b.invalid/engine.7z: HTTP 404 Not Found");
            await expect(fs.access(path.join(state.dir, "engine.7z"))).rejects.toThrow();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("ignores Content-Length for an encoded response and uses the release's size instead", async () => {
        getEngineReleaseInfo.mockResolvedValue({
            filename: "engine.7z",
            size: 3,
            mirrors: ["https://example.invalid/engine.7z"],
        });
        extract7z.mockImplementationOnce(async (_archivePath, destinationPath) => {
            await fs.mkdir(path.join(destinationPath, "AI", "Skirmish"), { recursive: true });
        });
        vi.stubGlobal(
            "fetch",
            vi.fn<typeof fetch>().mockResolvedValue(
                new Response(new Uint8Array([1, 2, 3]), {
                    status: 200,
                    headers: { "content-encoding": "gzip", "content-length": "2" },
                })
            )
        );

        try {
            const provider = new EngineProvider();
            const totals: number[] = [];
            provider.onDownloadProgress.add((info) => totals.push(info.totalBytes));

            await provider.downloadEngine("2026.09.03");

            expect(new Set(totals)).toEqual(new Set([3]));
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("removes the archive and the partial engine directory when extraction fails", async () => {
        getEngineReleaseInfo.mockResolvedValue({
            filename: "engine.7z",
            size: 3,
            mirrors: ["https://example.invalid/engine.7z"],
        });
        extract7z.mockImplementationOnce(async (_archivePath, destinationPath) => {
            await fs.mkdir(path.join(destinationPath, "AI"), { recursive: true });
            throw new Error("disk full");
        });
        vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { status: 200 })));

        try {
            const provider = new EngineProvider();
            await expect(provider.downloadEngine("2026.09.03")).rejects.toThrow("disk full");
            await expect(fs.access(path.join(state.dir, "engine.7z"))).rejects.toThrow();
            await expect(fs.access(path.join(state.dir, "2026.09.03"))).rejects.toThrow();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("drops a failed download from the current downloads and reports the failure", async () => {
        getEngineReleaseInfo.mockResolvedValue({
            filename: "engine.7z",
            size: 100,
            mirrors: ["https://example.invalid/engine.7z"],
        });
        vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 404, statusText: "Not Found" })));

        try {
            const provider = new EngineProvider();
            const failed: string[] = [];
            provider.onDownloadFail.add((info) => failed.push(info.id));

            await expect(provider.downloadEngine("2026.09.03")).rejects.toThrow();

            expect(provider.currentDownloads).toEqual([]);
            expect(failed).toEqual(["2026.09.03"]);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("reports no download failure when the release lookup fails before the download starts", async () => {
        getEngineReleaseInfo.mockRejectedValue(new Error("No engine release found"));

        const provider = new EngineProvider();
        const failed: string[] = [];
        provider.onDownloadFail.add((info) => failed.push(info.id));

        await expect(provider.downloadEngine("2026.09.03")).rejects.toThrow("No engine release found");

        expect(provider.currentDownloads).toEqual([]);
        expect(failed).toEqual([]);
    });
});
