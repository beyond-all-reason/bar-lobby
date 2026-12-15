// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { Value } from "@sinclair/typebox/value";
import { configSchema } from "@main/json/model/config";

const store = vi.hoisted(() => ({ dir: "" }));

vi.mock("@main/config/app", () => ({ CONFIG_PATH: store.dir }));
vi.mock("@main/typed-ipc", () => ({ ipcMain: { handle: vi.fn() } }));

// Index of the button chosen on the invalid override dialog: 0 quits, 1 continues without it.
const electronMock = vi.hoisted(() => ({
    dialog: { showMessageBoxSync: vi.fn() },
    app: { exit: vi.fn() },
    net: { fetch: (...args: Parameters<typeof fetch>) => fetch(...args) },
}));
vi.mock("electron", () => electronMock);
const QUIT = 0;
const CONTINUE = 1;

const configFile = () => path.join(store.dir, "config.json");
const localConfigFile = () => path.join(store.dir, "local-config.json");

function respondWith(body: unknown) {
    return { ok: true, status: 200, statusText: "OK", json: async () => body };
}

let fetchMock: ReturnType<typeof vi.fn>;
const originalArgv = process.argv;

async function loadService() {
    vi.resetModules();
    const { configService } = await import("@main/services/config.service");
    await configService.init();

    return configService;
}

function useLocalConfig(contents: Record<string, unknown>) {
    fs.writeFileSync(localConfigFile(), JSON.stringify(contents));
    process.argv = [originalArgv[0], "app", `--config=${localConfigFile()}`];
}

beforeAll(() => {
    store.dir = fs.mkdtempSync(path.join(os.tmpdir(), "bar-config-"));
});

afterAll(() => {
    fs.rmSync(store.dir, { recursive: true, force: true });
});

beforeEach(() => {
    fs.rmSync(configFile(), { force: true });
    fs.rmSync(`${configFile()}.invalid`, { force: true });
    fs.rmSync(localConfigFile(), { force: true });
    process.argv = [originalArgv[0], "app"];
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    electronMock.dialog.showMessageBoxSync.mockReset().mockReturnValue(CONTINUE);
    electronMock.app.exit.mockReset();
});

afterEach(() => {
    process.argv = originalArgv;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("local config", () => {
    it("never fetches the remote config", async () => {
        useLocalConfig({});
        fetchMock.mockResolvedValue(respondWith({ latestGameVersion: "byar:remote" }));

        const service = await loadService();
        await service.fetchConfig();

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("fills what a partial file leaves out with the defaults, not the cached remote values", async () => {
        fetchMock.mockResolvedValue(respondWith({ latestGameVersion: "byar:remote", rapidGame: "remote" }));
        await loadService();

        useLocalConfig({ latestGameVersion: "byar:local" });
        const service = await loadService();

        expect(service.getConfig().latestGameVersion).toBe("byar:local");
        expect(service.getConfig().rapidGame).toBe(Value.Create(configSchema).rapidGame);
    });

    it("ignores a file with a value of the wrong type and fetches the remote config", async () => {
        useLocalConfig({ defaultServers: "wss://not-a-list" });
        fetchMock.mockResolvedValue(respondWith({ latestGameVersion: "byar:remote" }));

        const service = await loadService();

        expect(fetchMock).toHaveBeenCalled();
        expect(service.getConfig().latestGameVersion).toBe("byar:remote");
        expect(service.getConfig().defaultServers).toEqual(Value.Create(configSchema).defaultServers);
    });

    it("ignores a file that is not JSON and fetches the remote config", async () => {
        fs.writeFileSync(localConfigFile(), "{ not json");
        process.argv = [originalArgv[0], "app", `--config=${localConfigFile()}`];
        fetchMock.mockResolvedValue(respondWith({ latestGameVersion: "byar:remote" }));

        const service = await loadService();

        expect(fetchMock).toHaveBeenCalled();
        expect(service.getConfig().latestGameVersion).toBe("byar:remote");
    });

    it("asks before continuing without an invalid file", async () => {
        useLocalConfig({ defaultServers: [] });

        await loadService();

        expect(electronMock.dialog.showMessageBoxSync).toHaveBeenCalledOnce();
        expect(electronMock.app.exit).not.toHaveBeenCalled();
    });

    it("exits when the user chooses to quit over an invalid file", async () => {
        useLocalConfig({ defaultServers: [] });
        electronMock.dialog.showMessageBoxSync.mockReturnValue(QUIT);

        await loadService();

        expect(electronMock.app.exit).toHaveBeenCalledWith(1);
    });

    // config.json is the cache of the remote config, and a launch that can't fetch falls back to it.
    it("is not left behind in the cache for a later launch without it", async () => {
        fetchMock.mockResolvedValue(respondWith({ defaultServers: ["wss://remote.example"] }));
        await loadService();

        useLocalConfig({ defaultServers: ["ws://localhost:4000"] });
        expect((await loadService()).getConfig().defaultServers).toEqual(["ws://localhost:4000"]);

        process.argv = [originalArgv[0], "app"];
        fetchMock.mockRejectedValue(new Error("offline"));
        const service = await loadService();

        expect(service.getConfig().defaultServers).toEqual(["wss://remote.example"]);
    });

    it("does not ask about a valid file", async () => {
        useLocalConfig({ latestGameVersion: "byar:local" });

        await loadService();

        expect(electronMock.dialog.showMessageBoxSync).not.toHaveBeenCalled();
    });
});

describe("remote config", () => {
    it("gives up on a fetch that hangs and starts with the cached config", async () => {
        fetchMock.mockResolvedValue(respondWith({ latestGameVersion: "byar:cached" }));
        await loadService();

        const timeout = new AbortController();
        vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
        // Never settles on its own, only when the timeout signal fires, which it does once the fetch has started.
        fetchMock.mockImplementation((_url: string, init: RequestInit) => {
            const hung = new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
            timeout.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
            return hung;
        });

        const service = await loadService();

        expect(fetchMock).toHaveBeenLastCalledWith(expect.any(String), { signal: timeout.signal });

        expect(service.getConfig().latestGameVersion).toBe("byar:cached");
    });
});

describe("stored config", () => {
    it("falls back to the defaults when config.json is not JSON", async () => {
        fs.writeFileSync(configFile(), "{ not json");
        fetchMock.mockRejectedValue(new Error("offline"));

        const service = await loadService();

        expect(service.getConfig().defaultServers[0]).toBe(Value.Create(configSchema).defaultServers[0]);
        expect(fs.existsSync(`${configFile()}.invalid`)).toBe(true);
    });
});

// The first default is the server for everyone without an override, so a config without one is unusable.
describe("default servers", () => {
    it("ignores a local file with no default servers", async () => {
        useLocalConfig({ defaultServers: [] });
        fetchMock.mockRejectedValue(new Error("offline"));

        const service = await loadService();

        expect(service.getConfig().defaultServers).toEqual(Value.Create(configSchema).defaultServers);
    });

    it("ignores a remote config with no default servers", async () => {
        fetchMock.mockResolvedValue(respondWith({ defaultServers: ["wss://alpha.beyondallreason.info"] }));
        await loadService();

        fetchMock.mockResolvedValue(respondWith({ defaultServers: [] }));
        const service = await loadService();

        expect(service.getConfig().defaultServers).toEqual(["wss://alpha.beyondallreason.info"]);
    });
});

describe("regions", () => {
    it("defaults to an empty list when omitted", async () => {
        fetchMock.mockResolvedValue(respondWith({}));

        const service = await loadService();

        expect(service.getConfig().regions).toEqual([]);
    });

    it("loads regions from a local config override", async () => {
        useLocalConfig({ regions: ["EU-1", "US-2", "AU-4"] });

        const service = await loadService();

        expect(service.getConfig().regions).toEqual(["EU-1", "US-2", "AU-4"]);
    });

    it("updates and clears regions when the remote config changes", async () => {
        fetchMock.mockResolvedValue(respondWith({ regions: ["EU-1", "US-2"] }));
        expect((await loadService()).getConfig().regions).toEqual(["EU-1", "US-2"]);

        fetchMock.mockResolvedValue(respondWith({ regions: ["AU-4", "test"] }));
        expect((await loadService()).getConfig().regions).toEqual(["AU-4", "test"]);

        fetchMock.mockResolvedValue(respondWith({}));
        expect((await loadService()).getConfig().regions).toEqual([]);
    });

    it("fills regions with the default when a stored config.json predates the property", async () => {
        const stored = Value.Create(configSchema) as Record<string, unknown>;
        stored.latestGameVersion = "byar:stored";
        delete stored.regions;
        fs.writeFileSync(configFile(), JSON.stringify(stored));
        fetchMock.mockRejectedValue(new Error("offline"));

        const service = await loadService();

        expect(service.getConfig().latestGameVersion).toBe("byar:stored");
        expect(service.getConfig().regions).toEqual([]);
        expect(fs.existsSync(`${configFile()}.invalid`)).toBe(false);
    });

    it("rejects invalid regions in local and remote configs", async () => {
        fetchMock.mockResolvedValue(respondWith({ regions: ["EU-1"] }));
        await loadService();

        fetchMock.mockResolvedValue(respondWith({ regions: ["EU-1", ""] }));
        expect((await loadService()).getConfig().regions).toEqual(["EU-1"]);

        fetchMock.mockResolvedValue(respondWith({ regions: ["EU-1", "EU-1"] }));
        expect((await loadService()).getConfig().regions).toEqual(["EU-1"]);

        useLocalConfig({ regions: "EU-1" });
        fetchMock.mockRejectedValue(new Error("offline"));
        expect((await loadService()).getConfig().regions).toEqual(["EU-1"]);
        expect(electronMock.dialog.showMessageBoxSync).toHaveBeenCalledOnce();
    });
});
