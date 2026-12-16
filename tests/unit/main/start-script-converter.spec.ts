// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs/promises";
import os from "os";
import path from "path";
import zlib from "zlib";
import { DemoParser } from "sdfz-demo-parser";
import { describe, expect, it } from "vitest";

import { BattleWithMetadata, GameModeID, StartPosType } from "@main/game/battle/battle-types";
import { Faction } from "@shared/battle-types";
import { startScriptConverter } from "@main/utils/start-script-converter";

type Arrangement = {
    startboxes: { poly: { x: number; y: number; strength?: number }[] }[];
    maxPlayersPerStartbox?: number;
};

const polygonSet = [
    {
        maxPlayersPerStartbox: 8,
        startboxes: [
            {
                poly: [
                    { x: 0, y: 0 },
                    { x: 60, y: 0 },
                    { x: 30, y: 60, strength: 1 },
                ],
            },
            {
                poly: [
                    { x: 140, y: 200 },
                    { x: 200, y: 200 },
                    { x: 170, y: 140 },
                ],
            },
        ],
    },
];

function twoTeamBattle(mapOptions: Record<string, unknown>): BattleWithMetadata {
    return {
        isOnline: false,
        spectators: [],
        me: { id: "0", user: { username: "p1", userId: "1" } },
        teams: [{ participants: [{ id: "0", user: { username: "p1", userId: "1" } }] }, { participants: [{ id: "1", user: { username: "p2", userId: "2" } }] }],
        battleOptions: {
            gameVersion: "test",
            gameMode: { id: GameModeID.CLASSIC, options: {} },
            map: { springName: "Test Map", startboxesSet: polygonSet, playerCountMax: 16 },
            mapOptions,
            restrictions: [],
        },
    } as unknown as BattleWithMetadata;
}

function decodeModoption(script: string, pattern: RegExp): unknown {
    const match = script.match(pattern);
    if (!match) throw new Error(`modoption not found in start script: ${pattern}`);
    return JSON.parse(zlib.inflateSync(Buffer.from(match[1], "base64url")).toString());
}

const SET = /mapmetadata_startboxes_set\s*=\s*([^;\s}]+)/;
const OVERRIDE = /mapmetadata_startbox_override\s*=\s*([^;\s}]+)/;

describe("start script bot factions", () => {
    it("passes a bot's selected faction to the engine team side", async () => {
        const battle = twoTeamBattle({ startPosType: StartPosType.Fixed });
        battle.teams[1].participants = [
            {
                id: "1",
                host: "0",
                aiShortName: "BARb",
                name: "Armada bot",
                aiOptions: {},
                faction: Faction.Armada,
            },
        ];

        const script = await startScriptConverter.generateScriptStr(battle);

        expect(script).toMatch(/\[team1\]\s*\{[^}]*side=Armada;/);
    });

    it("leaves the engine side unset when a bot has no selected faction", async () => {
        const battle = twoTeamBattle({ startPosType: StartPosType.Fixed });
        battle.teams[1].participants = [
            {
                id: "1",
                host: "0",
                aiShortName: "BARb",
                name: "Default bot",
                aiOptions: {},
            },
        ];

        const script = await startScriptConverter.generateScriptStr(battle);

        expect(script).not.toMatch(/\[team1\]\s*\{[^}]*side=/);
    });
});

describe("start script polygon startbox modoptions", () => {
    it("injects the set keyed by team count when a preset is selected", async () => {
        const script = await startScriptConverter.generateScriptStr(twoTeamBattle({ startPosType: StartPosType.Boxes, startBoxesIndex: 0 }));

        expect(script).toContain("mapmetadata_startboxes_set");
        expect(script).not.toContain("mapmetadata_startbox_override");

        const set = decodeModoption(script, SET) as Record<string, Arrangement>;
        expect(Object.keys(set)).toEqual(["2"]);
        expect(set["2"].startboxes).toHaveLength(2);
        expect(set["2"].startboxes[0].poly[2].strength).toBe(1);
    });

    it("injects an override alongside the map's set for custom drag-edited boxes", async () => {
        const script = await startScriptConverter.generateScriptStr(
            twoTeamBattle({
                startPosType: StartPosType.Boxes,
                customStartBoxes: [
                    { left: 0, top: 0, right: 0.25, bottom: 1 },
                    { left: 0.75, top: 0, right: 1, bottom: 1 },
                ],
            })
        );

        expect(Object.keys(decodeModoption(script, SET) as object)).toEqual(["2"]);

        const override = decodeModoption(script, OVERRIDE) as Arrangement;
        // single arrangement, not keyed by team count; matchOverride checks startboxes.length == numTeams
        expect(override.startboxes).toHaveLength(2);
        // a 2-point poly is opposite corners on the 0-200 grid
        expect(override.startboxes[0].poly).toEqual([
            { x: 0, y: 0 },
            { x: 50, y: 200 },
        ]);
    });

    it("sends each imported shape as the override while its custom rect still matches it", async () => {
        const shapes = polygonSet[0].startboxes.map((box) => box.poly);
        const rects = [
            { left: 0, top: 0, right: 0.3, bottom: 0.3 },
            { left: 0.7, top: 0.7, right: 1, bottom: 1 },
        ];

        const matching = await startScriptConverter.generateScriptStr(twoTeamBattle({ startPosType: StartPosType.Boxes, customStartBoxes: rects, customStartBoxShapes: shapes }));
        expect((decodeModoption(matching, OVERRIDE) as Arrangement).startboxes.map((box) => box.poly)).toEqual(shapes);

        const edited = await startScriptConverter.generateScriptStr(
            twoTeamBattle({ startPosType: StartPosType.Boxes, customStartBoxes: [rects[0], { left: 0.5, top: 0.7, right: 1, bottom: 1 }], customStartBoxShapes: shapes })
        );
        expect((decodeModoption(edited, OVERRIDE) as Arrangement).startboxes[0].poly).toEqual(shapes[0]);
        expect((decodeModoption(edited, OVERRIDE) as Arrangement).startboxes[1].poly).toEqual([
            { x: 100, y: 140 },
            { x: 200, y: 200 },
        ]);
    });
});

function buildMinimalSdfz(script: string): Buffer {
    const scriptBuf = Buffer.from(script, "utf8");
    const header = Buffer.alloc(352);
    header.write("spring demofile", 0, "ascii");
    header.writeInt32LE(5, 16);
    header.writeInt32LE(352, 20);
    header.write("test", 24, "ascii");
    header.writeInt32LE(scriptBuf.length, 304);
    return zlib.gzipSync(Buffer.concat([header, scriptBuf]));
}

describe("start script empty groups", () => {
    it("omits [ais] when a skirmish has no bots", async () => {
        const script = await startScriptConverter.generateScriptStr(twoTeamBattle({ startPosType: StartPosType.Fixed }));

        expect(script).not.toMatch(/\[ais\]/i);
        expect(script).not.toMatch(/\[ai\d+\]/i);
        expect(script).toMatch(/\[player0\]\s*\{/);
    });

    it("produces a botless skirmish script that sdfz-demo-parser can parse", async () => {
        const script = await startScriptConverter.generateScriptStr(twoTeamBattle({ startPosType: StartPosType.Fixed }));
        const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bar-lobby-sdfz-"));
        const demoPath = path.join(dir, "botless.sdfz");

        try {
            await fs.writeFile(demoPath, buildMinimalSdfz(script));
            const demo = await new DemoParser({ skipPackets: true }).parseDemo(demoPath);

            expect(demo.info.ais).toEqual([]);
            expect(demo.info.players).toHaveLength(2);
        } finally {
            await fs.rm(dir, { recursive: true, force: true });
        }
    });

    it("omits any empty group arrays passed to generateScriptString", () => {
        const script = startScriptConverter.generateScriptString({
            gametype: "test",
            mapname: "Test Map",
            ishost: 1,
            myplayername: "p1",
            allyTeams: [],
            teams: [],
            players: [],
            ais: [],
        });

        expect(script).not.toMatch(/\[(allyTeams|teams|players|ais)\]/i);
    });
});
