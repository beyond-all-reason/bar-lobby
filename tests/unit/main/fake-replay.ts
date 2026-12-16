// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import zlib from "node:zlib";

// A file laid out as a Recoil replay: gzip of a fixed header, the game's start script, the packets the game's
// one client was sent, each with its time and length, then the end of game statistics, which are left empty
// here as nothing in these tests reads them. See rts/System/LoadSave/demofile.h in the engine.

// The packets a result is read from, by the ids the engine gives them.
const NEWFRAME = 2;
const STARTPLAYING = 4;
const GAMEOVER = 30;
const LUAMSG = 50;

export type FakePacket = { atSeconds: number; bytes: Buffer };

// The countdown is over and the game starts: times in the game count from here.
export const startPlaying = (atSeconds: number): FakePacket => ({ atSeconds, bytes: Buffer.from([STARTPLAYING, 0, 0, 0, 0]) });

export const newFrame = (atSeconds: number): FakePacket => ({ atSeconds, bytes: Buffer.from([NEWFRAME]) });

// The game ended, with these allyteams as its winners. None is how a game nobody won ends.
export const gameOver = (atSeconds: number, winningAllyTeams: number[], playerNum = 0): FakePacket => ({
    atSeconds,
    bytes: Buffer.from([GAMEOVER, 3 + winningAllyTeams.length, playerNum, ...winningAllyTeams]),
});

// A message one of the game's Lua scripts sent, which the engine relays to every client and so records.
export function luaMessage(atSeconds: number, message: Buffer, playerNum = 0): FakePacket {
    const lead = Buffer.alloc(7);
    lead.writeUInt8(LUAMSG, 0);
    lead.writeUInt16LE(lead.length + message.length, 1);
    lead.writeUInt8(playerNum, 3);

    return { atSeconds, bytes: Buffer.concat([lead, message]) };
}

function header(engineVersion: string, scriptSize: number, streamSize: number): Buffer {
    const version = Buffer.alloc(256);
    version.write(engineVersion, "utf8");
    const counts = Buffer.alloc(4 * 12);
    counts.writeInt32LE(scriptSize, 0);
    counts.writeInt32LE(streamSize, 4);
    const start = Buffer.alloc(8);
    start.writeBigInt64LE(BigInt(Math.floor(Date.now() / 1000)));
    const size = 16 + 4 + 4 + version.length + 16 + start.length + counts.length;
    const sizes = Buffer.alloc(8);
    sizes.writeInt32LE(5, 0);
    sizes.writeInt32LE(size, 4);

    return Buffer.concat([Buffer.from("spring demofile\0"), sizes, version, Buffer.alloc(16, 7), start, counts]);
}

export function fakeReplay(script: string, packets: FakePacket[], engineVersion = "2026.07.04"): Buffer {
    const stream = Buffer.concat(
        packets.map(({ atSeconds, bytes }) => {
            const lead = Buffer.alloc(8);
            lead.writeFloatLE(atSeconds, 0);
            lead.writeUInt32LE(bytes.length, 4);

            return Buffer.concat([lead, bytes]);
        })
    );
    const scriptBytes = Buffer.from(script, "utf8");

    return zlib.gzipSync(Buffer.concat([header(engineVersion, scriptBytes.length, stream.length), scriptBytes, stream]));
}
