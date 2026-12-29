// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import zlib from "node:zlib";
import { type MissionResult, outcomeOf } from "@shared/content/mission-result";
import { SAVE_LIMITS, type SaveVariables } from "@shared/content/save";
import { scriptMission, scriptValue } from "./engine-save";
import { MTIME_SLACK_MS, type MissionLaunchRecord } from "./suspended-missions";
import { isReplayFile } from "../../config/replay-extensions";
import { logger } from "../../utils/logger";

const log = logger("mission-result.ts");

// When a mission's game ends, the game sends the campaign's variables as they then stand in a Lua message of
// this name, so that the replay records them: the name, a colon, then the variables as zlib-compressed JSON.
export const VARIABLES_MESSAGE = "MissionPersistentVariables";
// Well past what a save may hold, so only a message that isn't the game's is cut short.
const MAX_VARIABLES_JSON_BYTES = 4 * SAVE_LIMITS.variablesBytes;

// What a replay holds of how its game ended.
type ReplayedGame = {
    // The start script the game was played from.
    script: string;
    // The engine's game over message, if the game got that far: who won, and how far into the game, which a
    // replay with no start of the game in it can't tell.
    gameOver?: { winningAllyTeams: number[]; atMs?: number };
    // The last message of the mission's variables the game sent, as sent, if it sent one.
    variablesMessage?: Buffer;
};

// A Recoil replay, as far as it is read here: a gzip stream of a header, the game's start script, then the
// packets the game's client was sent, each led by its time in seconds and its length. The header says where
// the script starts and how long the script and the packets are. See rts/System/LoadSave/demofile.h in the engine.
const MAGIC = Buffer.from("spring demofile\0");
const HEADER_SIZE_AT = 20;
const SCRIPT_SIZE_AT = 304;
const PACKETS_SIZE_AT = 308;
const PACKET_LEAD_BYTES = 8;
// The packets read, by the ids the engine gives them, each with where its content starts.
const STARTPLAYING = 4;
const GAMEOVER = { id: 30, winnersAt: 3 };
const LUAMSG = { id: 50, messageAt: 7 };

const gunzip = promisify(zlib.gunzip);

/**
 * Reads what is needed from a replay, passing over every other packet. Throws for a file that isn't a whole
 * replay: the engine writes the file as it exits, so a game that crashed or was killed leaves an empty or
 * cut-off one.
 *
 * The replay list's parser is not used for this. It reads far more than is needed here, and importing it into
 * main would move it out of its worker's bundle, into a file the worker would then have to load beside it.
 */
async function readReplay(filePath: string): Promise<ReplayedGame> {
    const bytes = await gunzip(await fs.readFile(filePath));
    if (bytes.length < PACKETS_SIZE_AT + 4 || !bytes.subarray(0, MAGIC.length).equals(MAGIC)) {
        throw new Error("not a replay");
    }
    const scriptStart = bytes.readInt32LE(HEADER_SIZE_AT);
    const packetsStart = scriptStart + bytes.readInt32LE(SCRIPT_SIZE_AT);
    const packetsEnd = packetsStart + bytes.readInt32LE(PACKETS_SIZE_AT);
    if (scriptStart < PACKETS_SIZE_AT + 4 || packetsStart < scriptStart || packetsEnd < packetsStart || packetsEnd > bytes.length) {
        throw new Error("a replay whose header doesn't fit the file");
    }

    const variablesPrefix = Buffer.from(`${VARIABLES_MESSAGE}:`);
    let startedAtSeconds: number | undefined;
    let gameOver: ReplayedGame["gameOver"];
    let variablesMessage: Buffer | undefined;
    for (let at = packetsStart; at + PACKET_LEAD_BYTES <= packetsEnd; ) {
        const atSeconds = bytes.readFloatLE(at);
        const end = at + PACKET_LEAD_BYTES + bytes.readUInt32LE(at + 4);
        if (end > packetsEnd) {
            throw new Error("a replay whose last packet is cut off");
        }
        const packet = bytes.subarray(at + PACKET_LEAD_BYTES, end);
        at = end;

        if (packet[0] === STARTPLAYING && packet.length >= 5 && packet.readUInt32LE(1) === 0) {
            // The countdown is over: times in the game count from here.
            startedAtSeconds = atSeconds;
        } else if (packet[0] === GAMEOVER.id && packet.length >= GAMEOVER.winnersAt && !gameOver) {
            // In a game with one player there is one such message. Were there more, the first is when the game ended.
            const atMs = startedAtSeconds === undefined ? undefined : Math.round((atSeconds - startedAtSeconds) * 1000);
            gameOver = { winningAllyTeams: [...packet.subarray(GAMEOVER.winnersAt)], ...(atMs === undefined ? {} : { atMs }) };
        } else if (packet[0] === LUAMSG.id && packet.subarray(LUAMSG.messageAt, LUAMSG.messageAt + variablesPrefix.length).equals(variablesPrefix)) {
            variablesMessage = packet.subarray(LUAMSG.messageAt + variablesPrefix.length);
        }
    }

    return { script: bytes.toString("utf8", scriptStart, packetsStart), gameOver, variablesMessage };
}

// The body of each of a start script's sections of one kind, such as its players, by the section's number.
function sections(script: string, kind: string): Map<number, string> {
    return new Map([...script.matchAll(new RegExp(`\\[${kind}(\\d+)\\]\\s*\\{([^{}]*)\\}`, "gi"))].map(([, number, body]) => [Number(number), body]));
}

/**
 * The allyteam of the player a mission's start script has: the one it names as playing, or its only one.
 * Undefined when the script doesn't tell, which leaves the game without a result.
 */
function playerAllyTeamOf(script: string): number | undefined {
    const players = [...sections(script, "player").values()].filter((player) => !["1", "true"].includes(scriptValue(player, "spectator") ?? ""));
    const playing = scriptValue(script, "myplayername");
    const player = players.find((player) => scriptValue(player, "name") === playing) ?? (players.length === 1 ? players[0] : undefined);
    const team = player && scriptValue(player, "team");
    const allyTeam = team && /^\d+$/.test(team) ? scriptValue(sections(script, "team").get(Number(team)) ?? "", "allyteam") : undefined;

    return allyTeam && /^\d+$/.test(allyTeam) ? Number(allyTeam) : undefined;
}

/**
 * The variables in the game's message, or undefined when it holds none or can't be read. They are not checked
 * against what a save may hold here: recording the result does that, and refuses a result that breaks it.
 */
function variablesIn(message: Buffer): SaveVariables | undefined {
    try {
        const variables: unknown = JSON.parse(zlib.inflateSync(message, { maxOutputLength: MAX_VARIABLES_JSON_BYTES }).toString("utf8"));
        if (typeof variables !== "object" || variables === null || Array.isArray(variables)) {
            throw new Error("not a JSON object");
        }

        return Object.keys(variables).length > 0 ? (variables as SaveVariables) : undefined;
    } catch (err) {
        log.error(`The mission's variables can't be read, so its result is reported without them: ${err instanceof Error ? err.message : String(err)}`);
        return undefined;
    }
}

// A mission's result as its replay tells it, or undefined for a game that closed before the mission was won or lost.
function resultOf({ script, gameOver, variablesMessage }: ReplayedGame): MissionResult | undefined {
    const playerAllyTeam = playerAllyTeamOf(script);
    if (!gameOver || playerAllyTeam === undefined) {
        return undefined;
    }
    const outcome = outcomeOf(gameOver.winningAllyTeams, playerAllyTeam);
    if (!outcome) {
        return undefined;
    }
    const variables = variablesMessage && variablesIn(variablesMessage);

    return { outcome, ...(gameOver.atMs === undefined ? {} : { durationMs: gameOver.atMs }), ...(variables ? { variables } : {}) };
}

/**
 * After a mission's game has closed, how the mission ended, read from the replay the engine recorded of it.
 * Gives undefined when the mission was neither won nor lost, and when there is no replay to tell: the player
 * quit or saved and left, the game crashed or was killed before it wrote one, or recording is turned off.
 *
 * The engine writes every replay to one folder, so a replay is told to be this game's by when it was written
 * and by the mission its start script names, as a save made in the game is.
 */
export async function readMissionResult(replaysDir: string, launch: MissionLaunchRecord): Promise<MissionResult | undefined> {
    let names: string[];
    try {
        names = await fs.readdir(replaysDir);
    } catch {
        return undefined;
    }

    const written: { file: string; mtimeMs: number }[] = [];
    for (const name of names.filter(isReplayFile)) {
        const file = path.join(replaysDir, name);
        const mtimeMs = await fs.stat(file).then(
            (stat) => stat.mtimeMs,
            () => undefined
        );
        if (mtimeMs !== undefined && mtimeMs >= launch.startedAt - MTIME_SLACK_MS) {
            written.push({ file, mtimeMs });
        }
    }

    for (const { file } of written.sort((a, b) => b.mtimeMs - a.mtimeMs)) {
        try {
            const game = await readReplay(file);
            const mission = await scriptMission(game.script);
            if (mission?.archiveName === launch.archiveName && mission.entryPoint === launch.entryPoint) {
                return resultOf(game);
            }
        } catch (err) {
            log.warn(`Skipping ${file}: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    return undefined;
}
