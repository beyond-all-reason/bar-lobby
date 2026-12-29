// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEGAL_DOCUMENT_IDS } from "@shared/legal";

const state = vi.hoisted(() => ({ dir: "", profileId: "local", showEula: true }));
const log = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }));
const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => Promise<unknown>>());

vi.mock("@main/typed-ipc", () => ({ ipcMain: { handle: (channel: string, handler: (...args: unknown[]) => Promise<unknown>) => handlers.set(channel, handler) } }));
vi.mock("@main/utils/logger", () => ({ logger: () => log }));
vi.mock("@main/config/edition", () => ({
    EDITION_FEATURES: {
        get showEula() {
            return state.showEula;
        },
    },
}));
vi.mock("@main/config/app", async () => {
    const p = await import("path");

    return { getProfileConfigPath: () => p.join(state.dir, state.profileId) };
});

const { bundledSource, loadLegalTexts, readLegalSet } = await import("@main/legal/legal-sources");
const { legalService } = await import("@main/services/legal.service");

const file = () => path.join(state.dir, state.profileId, "legal.json");
const find = async (id: string) => (await legalService.getDocuments()).find((document) => document.id === id);
const version = async (id: string) => (await find(id))!.version;

beforeEach(async () => {
    vi.clearAllMocks();
    state.dir = fs.mkdtempSync(path.join(os.tmpdir(), "bar-legal-"));
    state.profileId = "local";
    state.showEula = true;
    await legalService.init();
});

afterEach(() => {
    fs.rmSync(state.dir, { recursive: true, force: true });
});

describe("accepting legal documents", () => {
    it("starts with nothing accepted", async () => {
        const documents = await legalService.getDocuments();

        expect(documents.map(({ id }) => id)).toEqual(LEGAL_DOCUMENT_IDS);
        expect(documents.every(({ acceptedVersion, postponedVersion }) => !acceptedVersion && !postponedVersion)).toBe(true);
    });

    it("keeps an acceptance across runs", async () => {
        const current = await version("eula");
        await legalService.accept("eula", current, "de");
        await legalService.init();

        expect((await find("eula"))!.acceptedVersion).toBe(current);
        expect(JSON.parse(fs.readFileSync(file(), "utf-8")).accepted.eula).toEqual({ version: current, locale: "de", acceptedAt: expect.any(String) });
    });

    it("reports the old version once a document has a new one", async () => {
        fs.writeFileSync(file(), JSON.stringify({ accepted: { tos: { version: "0", locale: "en", acceptedAt: "2026-01-01T00:00:00.000Z" } }, postponed: {} }));
        await legalService.init();

        const tos = await find("tos");
        expect(tos!.acceptedVersion).toBe("0");
        expect(tos!.version).not.toBe("0");
    });

    it("asks again when the file can't be read", async () => {
        fs.writeFileSync(file(), "{ not json");
        await legalService.init();

        expect((await find("eula"))!.acceptedVersion).toBeUndefined();
    });

    it("keeps each profile's own", async () => {
        await legalService.accept("eula", await version("eula"), "en");
        state.profileId = "76561198000000001";
        await legalService.init();

        expect((await find("eula"))!.acceptedVersion).toBeUndefined();
    });

    it("puts off the ones for online, and never the EULA", async () => {
        await legalService.postpone("coc", await version("coc"));

        expect((await find("coc"))!.postponedVersion).toBe(await version("coc"));
        await expect(legalService.postpone("eula", await version("eula"))).rejects.toMatchObject({ reason: "invalid_document" });
    });

    it("refuses a version that isn't the one in use", async () => {
        await expect(legalService.accept("tos", "0", "en")).rejects.toMatchObject({ reason: "invalid_document" });
        expect((await find("tos"))!.acceptedVersion).toBeUndefined();
    });

    it("leaves out only the EULA on an edition that doesn't show it", async () => {
        state.showEula = false;

        expect((await legalService.getDocuments()).map(({ id }) => id)).toEqual(["tos", "coc"]);
    });

    it("answers over IPC with a reason code", async () => {
        legalService.registerIpcHandlers();

        expect(await handlers.get("legal:accept")!({}, "tos", "0", "en")).toMatchObject({ status: "failed", reason: "invalid_document" });
        expect(await handlers.get("legal:getDocuments")!({})).toMatchObject({ status: "success" });
    });
});

describe("legal document sources", () => {
    const manifest = { eula: { version: "1" }, tos: { version: "2" }, coc: { version: "3" } };
    const files = { "eula/en.md": "EULA", "eula/de.md": "EULA auf Deutsch", "tos/en.md": "TOS", "coc/en.md": "COC" };

    it("reads every language of every document", () => {
        expect(readLegalSet(manifest, files)).toEqual({
            eula: { version: "1", texts: { en: "EULA", de: "EULA auf Deutsch" } },
            tos: { version: "2", texts: { en: "TOS" } },
            coc: { version: "3", texts: { en: "COC" } },
        });
    });

    it("has a usable bundled set", async () => {
        await expect(bundledSource.load()).resolves.toBeDefined();
    });

    it("refuses a set without one of the documents, or without its English text", () => {
        expect(() => readLegalSet({ tos: manifest.tos, coc: manifest.coc }, files)).toThrow("eula");
        expect(() => readLegalSet(manifest, { ...files, "eula/en.md": " " })).toThrow("eula has no en text");
    });

    it("goes on to the next source when one has none or can't be used, and says so", async () => {
        const texts = readLegalSet(manifest, files);
        const loaded = await loadLegalTexts([
            { name: "empty", load: async () => undefined },
            { name: "broken", load: async () => readLegalSet({}, files) },
            { name: "good", load: async () => texts },
        ]);

        expect(loaded).toBe(texts);
        expect(log.error).toHaveBeenCalledOnce();
        expect(log.error.mock.calls[0][0]).toContain("broken");
    });

    it("fails when no source has any", async () => {
        await expect(loadLegalTexts([{ name: "empty", load: async () => undefined }])).rejects.toThrow();
    });
});
