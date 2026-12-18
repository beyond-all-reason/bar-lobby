// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readMissionResult, VARIABLES_MESSAGE } from "@main/content/singleplayer/mission-result";
import { missionStartScript } from "@main/content/singleplayer/mission-script";
import type { MissionLaunchRecord } from "@main/content/singleplayer/suspended-missions";
import { outcomeOf } from "@shared/content/mission-result";
import type { MissionConfig } from "@shared/content/schema/mission-config";
import { fakeReplay, type FakePacket, gameOver, luaMessage, newFrame, startPlaying } from "./fake-replay";

let replays: string;

beforeEach(async () => {
    replays = await fs.mkdtemp(path.join(os.tmpdir(), "bar-mission-result-"));
});

afterEach(async () => {
    await fs.rm(replays, { recursive: true, force: true });
});

const ARCHIVE = "bar-campaign-sample-campaign 1.0";
const ENTRY_POINT = "campaigns/sample-campaign/mission01/mission.lua";

const launch = (overrides: Partial<MissionLaunchRecord> = {}): MissionLaunchRecord => ({
    item: { kind: "campaign", source: "official", rootId: "official", id: "sample-campaign" },
    missionId: "mission01",
    entryPoint: ENTRY_POINT,
    engineVersion: "2026.07.04",
    gameVersion: "Beyond All Reason test-31820-45ea098",
    archiveName: ARCHIVE,
    archiveSha256: "a".repeat(64),
    saveVersion: 1,
    startedAt: Date.now() - 60_000,
    ...overrides,
});

// The player's alliance is the second, so their allyteam is 1 and the enemy's is 0.
const CONFIG: MissionConfig = {
    alliances: { enemies: ["raiders"], goodGuys: ["heroes"] },
    playerTeam: ["heroes"],
    teamSettings: { raiders: { luaAI: "SampleAI" } },
};
const ENEMY = 0;
const PLAYER = 1;

// The start script as the client writes it for the mission, which the engine keeps in the replay.
const script = ({ archiveName = ARCHIVE, entryPoint = ENTRY_POINT } = {}) =>
    missionStartScript({ archiveName, mapName: "Sample Map 1.0", config: CONFIG, entryPoint, inputs: { difficulty: "Medium" }, playerName: "Commander" });

// The game started 20 seconds into the replay, once it had loaded.
const played = (...ending: FakePacket[]) => [startPlaying(20), newFrame(20.5), ...ending];

type ReplayOptions = { ageMs?: number; archiveName?: string; entryPoint?: string; rewrite?: (script: string) => string };

async function replay(name: string, packets: FakePacket[], { ageMs = 0, rewrite = (script) => script, ...options }: ReplayOptions = {}) {
    const file = path.join(replays, name);
    await fs.writeFile(file, fakeReplay(rewrite(await script(options)), packets));
    const time = new Date(Date.now() - ageMs);
    await fs.utimes(file, time, time);

    return file;
}

describe("outcomeOf", () => {
    it("is a victory when the player's allyteam is among the winners, and a failure when others won", () => {
        expect(outcomeOf([1], 1)).toBe("victory");
        expect(outcomeOf([0, 1], 1)).toBe("victory");
        expect(outcomeOf([0, 2], 1)).toBe("failure");
    });

    it("is no result when nobody won", () => {
        expect(outcomeOf([], 0)).toBeUndefined();
    });
});

describe("readMissionResult", () => {
    it("gives a victory and the mission's time for a game that ended with the player's allyteam winning", async () => {
        await replay("won.barreplay", played(gameOver(635.5, [PLAYER])));

        expect(await readMissionResult(replays, launch())).toEqual({ outcome: "victory", durationMs: 615_500 });
    });

    it("gives a failure for a game that ended with other allyteams winning", async () => {
        await replay("lost.sdfz", played(gameOver(140, [ENEMY, 2])));

        expect(await readMissionResult(replays, launch())).toEqual({ outcome: "failure", durationMs: 120_000 });
    });

    it("gives no result for a game the player quit before it ended", async () => {
        await replay("quit.barreplay", played(newFrame(300)));

        expect(await readMissionResult(replays, launch())).toBeUndefined();
    });

    it("gives no result for a game that ended with no winner, as a mission that failed to load does", async () => {
        await replay("not-loaded.barreplay", played(gameOver(21, [])));

        expect(await readMissionResult(replays, launch())).toBeUndefined();
    });

    it("gives no result for a replay cut off part way, or left empty, by a game that crashed or was killed", async () => {
        const whole = await fs.readFile(await replay("won.barreplay", played(gameOver(635.5, [PLAYER]))));
        await fs.writeFile(path.join(replays, "won.barreplay"), whole.subarray(0, whole.length / 2));
        expect(await readMissionResult(replays, launch())).toBeUndefined();

        await fs.writeFile(path.join(replays, "won.barreplay"), "");
        expect(await readMissionResult(replays, launch())).toBeUndefined();
    });

    it("gives no result for a file that isn't a replay, or whose header doesn't fit it", async () => {
        const file = await replay("won.barreplay", played(gameOver(635.5, [PLAYER])));
        const whole = zlib.gunzipSync(await fs.readFile(file));

        await fs.writeFile(file, zlib.gzipSync("spring savefile"));
        expect(await readMissionResult(replays, launch())).toBeUndefined();

        await fs.writeFile(file, zlib.gzipSync(Buffer.concat([Buffer.from("spring savefile\0"), whole.subarray(16)])));
        expect(await readMissionResult(replays, launch())).toBeUndefined();

        await fs.writeFile(file, zlib.gzipSync(whole.subarray(0, whole.length - 3)));
        expect(await readMissionResult(replays, launch())).toBeUndefined();

        await fs.writeFile(file, zlib.gzipSync(whole));
        expect(await readMissionResult(replays, launch())).toMatchObject({ outcome: "victory" });
    });

    it("reads the start script as the engine keeps it, with its own spacing", async () => {
        const asEngine = (script: string) => script.replace(/^[ \t]+/gm, "").replace(/ \{$/gm, "\n{");
        await replay("won.barreplay", played(gameOver(140, [PLAYER])), { rewrite: asEngine });
        expect(await readMissionResult(replays, launch())).toEqual({ outcome: "victory", durationMs: 120_000 });

        await replay("lost.barreplay", played(gameOver(140, [ENEMY])), { rewrite: asEngine });
        expect(await readMissionResult(replays, launch())).toEqual({ outcome: "failure", durationMs: 120_000 });
    });

    it("gives no result when the start script doesn't say which allyteam the player is on", async () => {
        const packets = played(gameOver(140, [PLAYER]));
        await replay("no-player.barreplay", packets, { rewrite: (script) => script.replace(/\[player0\] \{[^}]*\}/, "") });
        expect(await readMissionResult(replays, launch())).toBeUndefined();

        await replay("no-player.barreplay", packets, { rewrite: (script) => script.replace(/^(\s*)allyteam=\d+;$/gm, "$1allyteam=;") });
        expect(await readMissionResult(replays, launch())).toBeUndefined();

        await replay("no-player.barreplay", packets);
        expect(await readMissionResult(replays, launch())).toMatchObject({ outcome: "victory" });
    });

    it("gives no result when the game left no replay, or there is no replay folder", async () => {
        expect(await readMissionResult(replays, launch())).toBeUndefined();
        expect(await readMissionResult(path.join(replays, "missing"), launch())).toBeUndefined();
    });

    it("leaves out the time when the replay has no start to count it from, as a game continued from a save has", async () => {
        await replay("continued.barreplay", [newFrame(4), gameOver(300, [PLAYER])]);

        expect(await readMissionResult(replays, launch())).toEqual({ outcome: "victory" });
    });

    it("reads only this game's replay: one written since the launch, of this mission in this archive", async () => {
        await replay("earlier-play.barreplay", played(gameOver(100, [PLAYER])), { ageMs: 3_600_000 });
        await replay("another-mission.barreplay", played(gameOver(100, [PLAYER])), { entryPoint: "campaigns/sample-campaign/mission02/mission.lua" });
        await replay("another-archive.barreplay", played(gameOver(100, [PLAYER])), { archiveName: "bar-campaign-sample-campaign 2.0" });
        await fs.writeFile(path.join(replays, "skirmish.barreplay"), fakeReplay("[game]\n{\n\tgametype=Some Game 1.0;\n\tmapname=Sample Map 1.0;\n}\n", played(gameOver(100, [0]))));
        await fs.writeFile(path.join(replays, "notes.txt"), "not a replay");
        expect(await readMissionResult(replays, launch())).toBeUndefined();

        await replay("this-game.barreplay", played(gameOver(140, [ENEMY])));
        expect(await readMissionResult(replays, launch())).toEqual({ outcome: "failure", durationMs: 120_000 });
    });

    describe("the mission's variables", () => {
        // As the game sends them once the game is over: every variable the campaign then holds.
        const sent = (atSeconds: number, payload: Buffer) => luaMessage(atSeconds, Buffer.concat([Buffer.from(`${VARIABLES_MESSAGE}:`), payload]));
        const variables = (atSeconds: number, values: unknown) => sent(atSeconds, zlib.deflateSync(JSON.stringify(values)));

        it("come with the result of a game that was won or lost", async () => {
            await replay("won.barreplay", played(gameOver(140, [PLAYER]), variables(140.1, { lives: 3, hero: "alice", bridgeHeld: true })));
            expect(await readMissionResult(replays, launch())).toEqual({ outcome: "victory", durationMs: 120_000, variables: { lives: 3, hero: "alice", bridgeHeld: true } });

            await replay("lost.barreplay", played(gameOver(140, [ENEMY]), variables(140.1, { lives: 0 })));
            expect(await readMissionResult(replays, launch())).toEqual({ outcome: "failure", durationMs: 120_000, variables: { lives: 0 } });
        });

        it("are the last the game sent, among its other Lua messages", async () => {
            const chatter = luaMessage(30, Buffer.from([0xa3, 0x01, 0xff, 0x00, 0x80]));
            await replay("won.barreplay", played(chatter, gameOver(140, [PLAYER]), variables(140.1, { lives: 1 }), chatter, variables(140.2, { lives: 2 }), chatter));

            expect(await readMissionResult(replays, launch())).toMatchObject({ variables: { lives: 2 } });
        });

        it("are left out when the mission reported none", async () => {
            await replay("won.barreplay", played(gameOver(140, [PLAYER]), variables(140.1, {})));

            expect(await readMissionResult(replays, launch())).toEqual({ outcome: "victory", durationMs: 120_000 });
        });

        it("are left out, and the result still given, when they can't be read", async () => {
            for (const payload of [Buffer.from("not compressed"), zlib.deflateSync("[1, 2]"), zlib.deflateSync("{ not json"), zlib.deflateSync(Buffer.alloc(1024 * 1024, " "))]) {
                await replay("won.barreplay", played(gameOver(140, [PLAYER]), sent(140.1, payload)));

                expect(await readMissionResult(replays, launch())).toEqual({ outcome: "victory", durationMs: 120_000 });
            }
        });

        it("make no result of a game that didn't end", async () => {
            await replay("quit.barreplay", played(variables(140.1, { lives: 3 })));

            expect(await readMissionResult(replays, launch())).toBeUndefined();
        });
    });

    it("reads the newest replay when the mission was played more than once since the launch", async () => {
        await replay("first.barreplay", played(gameOver(140, [ENEMY])), { ageMs: 30_000 });
        await replay("second.barreplay", played(gameOver(635.5, [PLAYER])));

        expect(await readMissionResult(replays, launch())).toEqual({ outcome: "victory", durationMs: 615_500 });
    });
});
