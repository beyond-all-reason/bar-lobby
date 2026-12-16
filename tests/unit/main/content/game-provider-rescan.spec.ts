// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { games } = vi.hoisted(() => ({ games: { dir: "" } }));

vi.mock("@main/config/app", () => ({
    STATE_PATH: undefined,
    getRapidIndexPath: () => "/rapid",
    getPackagePath: () => "/packages",
    getPoolPath: () => "/pool",
    getGamePaths: () => [games.dir],
}));
vi.mock("@main/utils/logger", () => ({ logger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }));
vi.mock("@main/utils/checksums", () => ({ calcChecksum: vi.fn() }));
vi.mock("@main/content/engine/engine-provider", () => ({ engineProvider: { onDownloadComplete: { add: vi.fn() }, getDefaultEngine: () => undefined } }));
vi.mock("@main/services/config.service", () => ({ configService: { getConfig: vi.fn(() => ({})) } }));

import { GameProvider } from "@main/content/game/game-provider";

function addGame(name: string) {
    fs.mkdirSync(path.join(games.dir, name), { recursive: true });
    fs.writeFileSync(path.join(games.dir, name, "modoptions.lua"), 'return { { key = "a", name = "A", type = "bool", def = true } }');
    fs.writeFileSync(path.join(games.dir, name, "luaai.lua"), 'return { { name = "SimpleAI", desc = "AI" } }');
}

beforeEach(() => {
    games.dir = fs.mkdtempSync(path.join(os.tmpdir(), "games-"));
});

afterEach(() => {
    fs.rmSync(games.dir, { recursive: true, force: true });
});

describe("rescanLocalGames", () => {
    it("adds new local games and drops deleted ones, leaving the rest", async () => {
        const provider = new GameProvider();
        provider.availableVersions.set("byar-test-1", { gameVersion: "byar-test-1", packageMd5: "abc", luaOptionSections: [], ais: [] });
        addGame("Old.sdd");
        await provider.rescanLocalGames();

        fs.rmSync(path.join(games.dir, "Old.sdd"), { recursive: true });
        addGame("BAR-team.sdd");
        await provider.rescanLocalGames();

        expect([...provider.availableVersions.keys()].sort()).toEqual(["BAR-team.sdd", "byar-test-1"]);
    });
});
