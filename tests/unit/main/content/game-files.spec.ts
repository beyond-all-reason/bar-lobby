// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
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
        const files = await getGameFiles("custom.sdd", ["modoptions.lua", "luaai.lua"], true);

        expect(files.map((file) => file.fileName).sort()).toEqual(["luaai.lua", "modoptions.lua"]);
        const modoptions = files.find((file) => file.fileName === "modoptions.lua");
        expect(modoptions?.data.toString()).toBe("return { opt = 1 }");
    });

    it("matches nested patterns using either slash or backslash separators", async () => {
        const files = await getGameFiles("custom.sdd", "units\\t1\\*.lua", false);

        expect(files).toHaveLength(1);
        expect(files[0].fileName).toBe("bot.lua");
        expect(files[0].archivePath).toBe(path.join(state.gamesDir, "custom.sdd", "units", "t1", "bot.lua"));
    });
});
