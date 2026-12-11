// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ gamesDir: "" }));

vi.mock("@main/config/app", () => ({
    getGamePaths: () => [state.gamesDir],
    getPackagePath: () => state.gamesDir,
    getPoolPath: () => state.gamesDir,
}));

const { getGameFiles } = await import("@main/content/game/game-files");

describe("getGameFiles (.sdd custom game directories)", () => {
    beforeEach(async () => {
        state.gamesDir = await fs.mkdtemp(path.join(os.tmpdir(), "bar-game-files-"));
        const sddDir = path.join(state.gamesDir, "custom.sdd");
        await fs.mkdir(path.join(sddDir, "units", "t1"), { recursive: true });
        await fs.writeFile(path.join(sddDir, "modoptions.lua"), "return { opt = 1 }");
        await fs.writeFile(path.join(sddDir, "luaai.lua"), "return {}");
        await fs.writeFile(path.join(sddDir, "units", "t1", "bot.lua"), "return { unit = true }");
    });

    afterEach(async () => {
        await fs.rm(state.gamesDir, { recursive: true, force: true });
    });

    it("resolves single and multiple glob patterns with parsed data", async () => {
        const single = await getGameFiles("custom.sdd", "modoptions.lua", true);
        expect(single.map((file) => file.fileName)).toEqual(["modoptions.lua"]);
        expect(single[0].data.toString()).toBe("return { opt = 1 }");

        const files = await getGameFiles("custom.sdd", ["modoptions.lua", "luaai.lua"], true);
        expect(files.map((file) => file.fileName).sort()).toEqual(["luaai.lua", "modoptions.lua"]);
    });

    it.each(["units/t1/*.lua", "units\\t1\\*.lua"])("matches nested pattern %s", async (pattern) => {
        const files = await getGameFiles("custom.sdd", pattern, false);

        expect(files).toHaveLength(1);
        expect(files[0].fileName).toBe("bot.lua");
        expect(files[0].archivePath).toBe(path.join(state.gamesDir, "custom.sdd", "units", "t1", "bot.lua"));
    });

    it("treats a leading slash as the game root", async () => {
        const files = await getGameFiles("custom.sdd", "/modoptions.lua", false);

        expect(files.map((file) => file.fileName)).toEqual(["modoptions.lua"]);
    });

    it("rejects patterns that leave the game root", async () => {
        await expect(getGameFiles("custom.sdd", "../*.sdd", false)).rejects.toThrow("escapes the game root");
    });
});

describe("getGameFiles (.sdp packages)", () => {
    beforeEach(async () => {
        state.gamesDir = await fs.mkdtemp(path.join(os.tmpdir(), "bar-game-files-"));
        const entries = ["modoptions.lua", "units/t1/bot.lua"].map((name) => {
            const nameBuf = Buffer.from(name, "utf-8");
            return Buffer.concat([Buffer.from([nameBuf.length]), nameBuf, Buffer.alloc(16, 0xab), Buffer.alloc(4), Buffer.alloc(4)]);
        });
        await fs.writeFile(path.join(state.gamesDir, "package.sdp"), zlib.gzipSync(Buffer.concat(entries)));
    });

    afterEach(async () => {
        await fs.rm(state.gamesDir, { recursive: true, force: true });
    });

    it.each(["units/t1/*.lua", "units\\t1\\*.lua"])("matches nested pattern %s", async (pattern) => {
        const files = await getGameFiles("package", pattern, false);

        expect(files.map((file) => file.fileName)).toEqual(["units/t1/bot.lua"]);
    });

    it("treats a leading slash as the game root", async () => {
        const files = await getGameFiles("package", "/modoptions.lua", false);

        expect(files.map((file) => file.fileName)).toEqual(["modoptions.lua"]);
    });
});
