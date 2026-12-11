// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dirs = vi.hoisted(() => ({ logsPath: "", writeDataPath: "" }));
const packSpecificFiles = vi.hoisted(() => vi.fn<(outputPath: string, files: string[]) => Promise<void>>(async () => undefined));

vi.mock("electron", () => ({ net: { fetch: (...args: Parameters<typeof fetch>) => fetch(...args) } }));
vi.mock("@main/typed-ipc", () => ({ ipcMain: { handle: vi.fn() } }));
vi.mock("@main/config/app", () => ({
    get LOGS_PATH() {
        return dirs.logsPath;
    },
    get WRITE_DATA_PATH() {
        return dirs.writeDataPath;
    },
}));
vi.mock("@main/utils/pack-7z", () => ({ packSpecificFiles }));
vi.mock("@main/utils/logger", () => ({ logger: () => ({ debug: vi.fn(), info: vi.fn(), error: vi.fn(), fatal: vi.fn() }) }));
vi.mock("@main/services/config.service", () => ({ configService: { getConfig: () => ({ logUploadUrl: "https://example.invalid/" }) } }));

const { packLogFiles, purgeLogFiles, uploadLogFiles } = await import("@main/services/log.service");

describe("log service packing", () => {
    let tempRoot = "";

    beforeEach(async () => {
        tempRoot = await mkdtemp(path.join(tmpdir(), "bar-lobby-log-service-"));
        dirs.logsPath = path.join(tempRoot, "logs");
        dirs.writeDataPath = path.join(tempRoot, "data");
        await mkdir(dirs.logsPath, { recursive: true });
        await mkdir(dirs.writeDataPath, { recursive: true });
        packSpecificFiles.mockClear();
    });

    afterEach(async () => {
        await rm(tempRoot, { recursive: true, force: true });
    });

    it("includes WRITE_DATA_PATH/infolog.txt in the packed archive and cleans up the temporary copy", async () => {
        await writeFile(path.join(dirs.logsPath, "lobby-20261209T120000.log"), "lobby log\n");
        const infologSource = path.join(dirs.writeDataPath, "infolog.txt");
        await writeFile(infologSource, "[t=00:00:01] engine log\n");

        await packLogFiles();

        expect(packSpecificFiles).toHaveBeenCalledTimes(1);
        const packedFiles = packSpecificFiles.mock.calls[0][1];
        expect(packedFiles).toEqual([path.join(dirs.logsPath, "lobby-20261209T120000most_recent.log"), path.join(dirs.logsPath, "infolog.txt")]);

        await expect(access(path.join(dirs.logsPath, "infolog.txt"))).rejects.toThrow();
        await expect(access(infologSource)).resolves.toBeUndefined();
    });

    it("still packs lobby logs when infolog.txt does not exist", async () => {
        await writeFile(path.join(dirs.logsPath, "lobby-20261209T120000.log"), "lobby log\n");

        await packLogFiles();

        expect(packSpecificFiles).toHaveBeenCalledTimes(1);
        const packedFiles = packSpecificFiles.mock.calls[0][1];
        expect(packedFiles).toEqual([path.join(dirs.logsPath, "lobby-20261209T120000most_recent.log")]);
    });

    it("removes a leftover infolog.txt pack copy during purgeLogFiles", async () => {
        await writeFile(path.join(dirs.logsPath, "lobby-20261209T120000.log"), "lobby log\n");
        await writeFile(path.join(dirs.logsPath, "infolog.txt"), "stale copy\n");

        await purgeLogFiles();

        await expect(access(path.join(dirs.logsPath, "infolog.txt"))).rejects.toThrow();
    });

    it("uploads the packed archive with PUT and removes it on success", async () => {
        await writeFile(path.join(dirs.logsPath, "lobby-20261209T120000.log"), "lobby log\n");
        let createdArchive = "";
        packSpecificFiles.mockImplementationOnce(async (outputPath) => {
            createdArchive = outputPath;
            await writeFile(outputPath, Buffer.from("PK-zip-bytes"));
        });
        const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);

        try {
            const url = await uploadLogFiles();

            expect(url).toBe(`https://example.invalid/${path.basename(createdArchive)}`);
            expect(fetchMock).toHaveBeenCalledTimes(1);
            const [calledUrl, init] = fetchMock.mock.calls[0];
            expect(calledUrl).toBe(url);
            expect(init?.method).toBe("PUT");
            expect(init?.headers).toEqual({ "content-type": "application/zip" });
            expect(Buffer.from(init?.body as Uint8Array).toString()).toBe("PK-zip-bytes");
            await expect(access(createdArchive)).rejects.toThrow();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("throws on non-OK HTTP response when uploading logs", async () => {
        await writeFile(path.join(dirs.logsPath, "lobby-20261209T120000.log"), "lobby log\n");
        packSpecificFiles.mockImplementationOnce(async (outputPath) => {
            await writeFile(outputPath, Buffer.from("PK-zip-bytes"));
        });
        vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 500, statusText: "Internal Server Error" })));

        try {
            await expect(uploadLogFiles()).rejects.toThrow("Could not upload log file.");
        } finally {
            vi.unstubAllGlobals();
        }
    });
});
