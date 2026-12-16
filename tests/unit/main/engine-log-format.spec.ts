// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { Writable } from "node:stream";
import pino from "pino";
import PinoPretty from "pino-pretty";
import { describe, expect, it } from "vitest";
import { ENGINE_LOG_NAME, ENGINE_LOG_SEPARATOR, EngineLogBuffer, EngineLogStream, MAX_PENDING_LINE_LENGTH } from "@main/utils/engine-log-buffer";
import { logMessageFormat } from "@main/utils/log-message-format";

// Patterns mirrored from beyond-all-reason/stacktrace_translator (python-server/stacktrace_translator.py).
const RE_PREFIX = "^((\\[t=([0-9:\\.])\\*])?(?:\\[(?:f=)?\\s*-?\\d+]\\s*)?(?:[a-zA-Z]+:)?).*\\s*".replace("\\*", "*");
const RE_SUFFIX = "(?:[\\r\\n]+$)?";
const RE_VERSION = "(Error:)? ?(?:[sS]pring) ?([0-9]+\\.[0-9]+[\\.0-9]*(?:-[0-9]+-g[0-9a-f]+)?) ?([a-zA-Z0-9\\-]+)? ?(?:\\s*\\((?:[a-zA-Z0-9\\-]+)\\))?";
const RE_VERSION_STACKTRACE = new RegExp(`${RE_PREFIX}Stacktrace for ${RE_VERSION}:${RE_SUFFIX}`, "m");
const RE_VERSION_CRASHED = new RegExp(`${RE_PREFIX}${RE_VERSION} has crashed\\.${RE_SUFFIX}`, "m");
const RE_EXEBASE = new RegExp(`${RE_PREFIX}(0x[0-9a-f]{8,16})\\s+spring${RE_SUFFIX}`, "m");
const RE_MODULE_OFFSET = new RegExp(`^(\\[t=([0-9:\\.])*])?(?:\\[(?:f=)?\\s*-?\\d+]\\s*)? Error: (0x[a-fA-F0-9]+)\\t([a-zA-Z0-9\\-]+)${RE_SUFFIX}`, "gm");
const RE_EXCEPTION_ADDR = new RegExp(`^(\\[t=([0-9:\\.])*])?(?:\\[(?:f=)?\\s*-?\\d+]\\s*)? Error: Exception Address: (0x[a-fA-F0-9]+)${RE_SUFFIX}`, "gm");
const RE_STACKFRAME = new RegExp(`${RE_PREFIX}\\(\\d+\\)\\s+(.*(?:\\.exe|\\.dll))(?:\\([^)]*\\))?\\s+\\[(0x[\\dA-Fa-f]+)]${RE_SUFFIX}`, "gm");

function createPinoFormattedLog(chunks: (Buffer | string)[]): string {
    let output = "";
    const destination = new Writable({
        write(chunk, _encoding, callback) {
            output += chunk.toString();
            callback();
        },
    });
    const stream = PinoPretty({
        ...logMessageFormat,
        colorize: false,
        colorizeObjects: false,
        sync: true,
        destination,
    });
    const parent = pino({ level: "debug" }, stream);
    const engineLogger = parent.child(
        {
            filename: ENGINE_LOG_NAME,
            separator: ENGINE_LOG_SEPARATOR,
            date: "2026-12-09T20:00:00.000Z",
            source: "main",
        },
        { level: "info" }
    );

    const engineStream = new EngineLogStream((text) => engineLogger.info(text));
    for (const chunk of chunks) {
        engineStream.push(chunk);
    }
    engineStream.flush();

    return output;
}

describe("EngineLogBuffer", () => {
    it("reassembles lines split across chunks and strips CRLF", () => {
        const buffer = new EngineLogBuffer();

        expect(buffer.push(Buffer.from("[t=00:01] line "))).toEqual([]);
        expect(buffer.currentLine()).toBe("[t=00:01] line ");
        expect(buffer.push(Buffer.from("one\r\nline two\r"))).toEqual(["[t=00:01] line one"]);
        expect(buffer.push(Buffer.from("\nline three"))).toEqual(["line two"]);
        expect(buffer.flush()).toBe("line three");
        expect(buffer.flush()).toBeNull();
    });

    it("preserves multi-byte UTF-8 sequences split across chunks", () => {
        const buffer = new EngineLogBuffer();
        const encoded = Buffer.from("map: café\n", "utf8");

        expect(buffer.push(encoded.subarray(0, 9))).toEqual([]);
        expect(buffer.push(encoded.subarray(9))).toEqual(["map: café"]);
    });

    it("logs text held past the length limit as a line of its own", () => {
        const buffer = new EngineLogBuffer();
        const progress = "loading 50%\r".repeat(Math.ceil(MAX_PENDING_LINE_LENGTH / 12));

        expect(buffer.push(progress.slice(0, MAX_PENDING_LINE_LENGTH))).toEqual([]);
        const lines = buffer.push(progress.slice(MAX_PENDING_LINE_LENGTH) + "x");
        expect(lines).toHaveLength(1);
        expect(lines[0]).toHaveLength(progress.length + 1);
        expect(buffer.currentLine()).toBe("");
    });
});

describe("engine log stacktrace_translator compatibility", () => {
    it("keeps crash version, module offsets, exception address, and stack frames parseable across arbitrary chunk splits", () => {
        const crashOutput = [
            "[t=00:02:17.958926][f=0000304] Error: Spring 105.1.1-2127-g9568247 BAR105 has crashed.",
            "[t=00:02:17.958926][f=0000304] Error: Exception Address: 0x00007ff64c3283a7",
            "[t=00:02:17.958926][f=0000304] Error: DLL information:",
            "[t=00:02:17.958926][f=0000304] Error: 0x00007ff64baf0000\tspring",
            "[t=00:02:17.958926][f=0000304] Error: 0x00007ff9cfef0000\tntdll",
            "[t=00:02:17.962610][f=0000304] Error: Stacktrace for Spring 105.1.1-2127-g9568247 BAR105:",
            "[t=00:02:17.962610][f=0000304] Error: \t(0) D:\\Games\\BAR\\engine\\105.1.1-2127-g9568247 bar\\spring.exe [0x00007ff64c3283a7]",
            "[t=00:02:17.962610][f=0000304] Error: \t(1) D:\\Games\\BAR\\engine\\105.1.1-2127-g9568247 bar\\spring.exe [0x00007ff64c329000]",
        ].join("\r\n");

        // Split into awkward 37-byte chunks that cut directly through version lines, offsets, and stack frames.
        const raw = Buffer.from(crashOutput, "utf8");
        const chunks: Buffer[] = [];
        for (let offset = 0; offset < raw.length; offset += 37) {
            chunks.push(raw.subarray(offset, offset + 37));
        }

        const formattedLog = createPinoFormattedLog(chunks);

        const versionMatch = formattedLog.match(RE_VERSION_STACKTRACE);
        expect(versionMatch).not.toBeNull();
        expect(versionMatch?.[5]).toBe("105.1.1-2127-g9568247");
        expect(versionMatch?.[6]).toBe("BAR105");
        expect(formattedLog).toMatch(RE_VERSION_CRASHED);

        const exebaseMatch = formattedLog.match(RE_EXEBASE);
        expect(exebaseMatch?.[4]).toBe("0x00007ff64baf0000");

        const moduleOffsets = [...formattedLog.matchAll(RE_MODULE_OFFSET)].map((m) => [m[3], m[4]]);
        expect(moduleOffsets).toEqual([
            ["0x00007ff64baf0000", "spring"],
            ["0x00007ff9cfef0000", "ntdll"],
        ]);

        const exceptionAddresses = [...formattedLog.matchAll(RE_EXCEPTION_ADDR)].map((m) => m[3]);
        expect(exceptionAddresses).toEqual(["0x00007ff64c3283a7"]);

        const frames = [...formattedLog.matchAll(RE_STACKFRAME)].map((m) => [m[4], m[5]]);
        expect(frames).toEqual([
            ["D:\\Games\\BAR\\engine\\105.1.1-2127-g9568247 bar\\spring.exe", "0x00007ff64c3283a7"],
            ["D:\\Games\\BAR\\engine\\105.1.1-2127-g9568247 bar\\spring.exe", "0x00007ff64c329000"],
        ]);
    });
});
