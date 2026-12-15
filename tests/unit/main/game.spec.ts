// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { EventEmitter } from "node:events";
import * as fs from "fs";
import path from "node:path";
import type { Replay } from "@main/replays/replay";
import { EditionRefusalError } from "@shared/edition";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { ensure, spawn, session, beginSession, engineLog, teamGame } = vi.hoisted(() => {
    const session = { started: vi.fn(), end: vi.fn(async () => undefined) };
    const engineLog = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const teamGame = { engine: undefined as string | undefined, updating: false };
    return { ensure: vi.fn(), spawn: vi.fn(), session, beginSession: vi.fn(async () => session), engineLog, teamGame };
});

vi.mock("child_process", () => ({ spawn }));
vi.mock("fs", () => ({ promises: { writeFile: vi.fn(async () => undefined) } }));
vi.mock("@main/content/content-api", () => ({ contentAPI: { ensure, markUsed: vi.fn(async () => undefined) } }));
vi.mock("@main/game/engine-config/engine-config", () => ({ engineConfig: { beginSession } }));
vi.mock("@main/utils/start-script-converter", () => ({ startScriptConverter: { generateScriptStr: vi.fn(async () => "[game] {}") } }));
vi.mock("@main/utils/logger", () => ({
    logger: (name: string) => (name === "[RECOIL ENGINE]" ? engineLog : { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));
vi.mock("@main/team-game/team-game", () => ({ readEngine: async () => teamGame.engine, isTeamGameUpdating: () => teamGame.updating }));
vi.mock("@main/config/app", () => ({
    WRITE_DATA_PATH: "/state/data",
    REPLAYS_PATH: "/state/data/demos",
    ENGINE_DEFAULTS_PATH: "/state/engine-config/defaults",
    getEnginePath: () => "/assets/engine",
    getAssetsPath: () => "/assets",
}));

import { GameAPI } from "@main/game/game";

const script = `[game] {
    mapname=Quicksilver 1.2;
    gametype=Beyond All Reason test-1-abc;
}`;

describe("GameAPI launch", () => {
    let game: GameAPI;

    beforeEach(() => {
        ensure.mockReset().mockResolvedValue(undefined);
        beginSession.mockClear();
        session.started.mockClear();
        session.end.mockClear();
        // Spawning is where these tests stop: anything that reaches it has already passed the content check.
        spawn.mockReset().mockImplementation(() => {
            throw new Error("spawned");
        });
        game = new GameAPI();
    });

    it("asks for the map along with the engine and game", async () => {
        await expect(game.launchScript({ engineVersion: "2025.01.3", gameVersion: "byar:test", script })).rejects.toThrow("spawned");

        expect(ensure).toHaveBeenCalledWith([
            { type: "engine", id: "2025.01.3" },
            { type: "game", id: "Beyond All Reason test-1-abc" },
            { type: "map", id: "Quicksilver 1.2" },
        ]);
    });

    it("runs a team game script on the engine the team game names, and not while it updates", async () => {
        const teamScript = script.replace("gametype=Beyond All Reason test-1-abc;", "gametype=BAR-team.sdd;");
        teamGame.engine = "2026.11.08";
        await expect(game.launchScript({ engineVersion: "2025.01.3", gameVersion: "byar:test", script: teamScript })).rejects.toThrow("spawned");
        expect(ensure).toHaveBeenCalledWith(expect.arrayContaining([{ type: "engine", id: "2026.11.08" }]));

        ensure.mockClear();
        await expect(game.launchReplay({ engineVersion: "2025.01.3", gameVersion: "BAR-team.sdd", mapSpringName: "Quicksilver 1.2", fileName: "a.sdfz" } as Replay)).rejects.toThrow("spawned");
        expect(ensure).toHaveBeenCalledWith(expect.arrayContaining([{ type: "engine", id: "2026.11.08" }]));

        teamGame.updating = true;
        await expect(game.launchScript({ engineVersion: "2025.01.3", gameVersion: "byar:test", script: teamScript })).rejects.toThrow("The team game is updating");
        teamGame.engine = undefined;
        teamGame.updating = false;
    });

    // Which content is refused is up to ensure, which is mocked here, so one refusal stands for all of them.
    it("does not start the game when content cannot be had", async () => {
        ensure.mockRejectedValue(new EditionRefusalError("content_unavailable_in_edition", "missing"));

        await expect(game.launchReplay({ engineVersion: "2025.01.3", gameVersion: "Beyond All Reason test-1-abc", mapSpringName: "Quicksilver 1.2", fileName: "a.sdfz" } as Replay)).rejects.toThrow(
            "content_unavailable_in_edition"
        );

        expect(spawn).not.toHaveBeenCalled();
    });

    it("leaves the map out when the launch does not name one", async () => {
        await expect(game.launchMultiplayer({ engineVersion: "2025.01.3", gameVersion: "Beyond All Reason test-1-abc", springString: "spring://host" })).rejects.toThrow("spawned");

        expect(ensure).toHaveBeenCalledWith([
            { type: "engine", id: "2025.01.3" },
            { type: "game", id: "Beyond All Reason test-1-abc" },
        ]);
    });

    // The mission archive and a map the mission ships are on the engine's path, but aren't content to fetch.
    it("launches a mission with its own data directories, asking only for the engine and base game", async () => {
        const dataDirs = ["/content/campaigns/sample", "/content/campaigns/sample/shared", "/content/campaigns/sample/mission01"];

        await expect(game.launchMission({ engineVersion: "2026.07.04", gameVersion: "Beyond All Reason test-31820-45ea098", script: "[game] {}", dataDirs })).rejects.toThrow("spawned");

        expect(ensure).toHaveBeenCalledWith([
            { type: "engine", id: "2026.07.04" },
            { type: "game", id: "Beyond All Reason test-31820-45ea098" },
        ]);
        expect(spawn.mock.calls[0][2].env.SPRING_DATADIR).toBe(["/state/engine-config/defaults", "/assets", ...dataDirs].join(path.delimiter));
    });

    it("gives other launches the assets alone", async () => {
        await expect(game.launchScript({ engineVersion: "2025.01.3", gameVersion: "byar:test", script })).rejects.toThrow("spawned");

        expect(spawn.mock.calls[0][2].env.SPRING_DATADIR).toBe(["/state/engine-config/defaults", "/assets"].join(path.delimiter));
    });
});

// A process the test drives: it prints, exits and closes when told to.
function fakeProcess(pid = 4242) {
    const proc = Object.assign(new EventEmitter(), { pid, stdout: new EventEmitter(), stderr: new EventEmitter(), kill: vi.fn() });
    const print = (text: string) => proc.stdout.emit("data", Buffer.from(text));
    const close = (code = 0) => {
        proc.emit("exit", code);
        proc.emit("close", code);
    };

    return { proc, print, close };
}

describe("GameAPI engine settings session", () => {
    let game: GameAPI;

    beforeEach(() => {
        ensure.mockReset().mockResolvedValue(undefined);
        beginSession.mockClear();
        session.started.mockClear();
        session.end.mockClear();
        spawn.mockReset();
        game = new GameAPI();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const launch = () => game.launchMultiplayer({ engineVersion: "2026.07.04", gameVersion: "Beyond All Reason test-1-abc", springString: "spring://host" });

    it("begins the session for the launch's engine only once its content is there", async () => {
        ensure.mockRejectedValue(new Error("missing"));
        await expect(launch()).rejects.toThrow("missing");
        expect(beginSession).not.toHaveBeenCalled();

        ensure.mockResolvedValue(undefined);
        spawn.mockImplementation(() => {
            throw new Error("spawned");
        });
        await expect(launch()).rejects.toThrow("spawned");
        expect(beginSession).toHaveBeenCalledWith("2026.07.04");
    });

    it("ends the session when spawning throws", async () => {
        spawn.mockImplementation(() => {
            throw new Error("spawned");
        });
        await expect(launch()).rejects.toThrow("spawned");

        expect(session.end).toHaveBeenCalled();
    });

    it("records the pid, and ends the session on close rather than on the engine's last log line", async () => {
        const { proc, print, close } = fakeProcess();
        spawn.mockReturnValue(proc);
        const launched = launch();
        await vi.waitFor(() => expect(spawn).toHaveBeenCalled());
        print("[Game::Load]");
        await launched;

        expect(session.started).toHaveBeenCalledWith(4242);

        print("[SpringApp::Kill][8]");
        expect(session.end).not.toHaveBeenCalled();

        close();
        expect(session.end).toHaveBeenCalledTimes(1);
    });

    it("ends the session when the process can't be started", async () => {
        const { proc } = fakeProcess();
        spawn.mockReturnValue(proc);
        void launch().catch(() => {});
        await vi.waitFor(() => expect(spawn).toHaveBeenCalled());
        proc.emit("error", new Error("spawn ENOENT"));

        expect(session.end).toHaveBeenCalled();
    });

    it("waits for a game that asked to close before the next launch begins its session", async () => {
        const first = fakeProcess(1);
        spawn.mockReturnValueOnce(first.proc);
        const launched = launch();
        await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1));
        first.print("[Game::Load]");
        await launched;
        first.print("[SpringApp::Kill][8]");

        const second = fakeProcess(2);
        spawn.mockReturnValueOnce(second.proc);
        void launch().catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(beginSession).toHaveBeenCalledTimes(1);

        first.close();
        await vi.waitFor(() => expect(beginSession).toHaveBeenCalledTimes(2));
        expect(first.proc.kill).not.toHaveBeenCalled();
    });

    it("stops a game that asked to close but hasn't after 15 seconds", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const first = fakeProcess(1);
        spawn.mockReturnValueOnce(first.proc);
        first.proc.kill.mockImplementation(() => first.close());
        const launched = launch();
        await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1));
        first.print("[Game::Load]");
        await launched;
        first.print("[SpringApp::Kill][8]");

        spawn.mockReturnValueOnce(fakeProcess(2).proc);
        void launch().catch(() => {});
        await vi.advanceTimersByTimeAsync(14_999);
        expect(first.proc.kill).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);
        expect(first.proc.kill).toHaveBeenCalled();
        await vi.waitFor(() => expect(beginSession).toHaveBeenCalledTimes(2));
    });

    it("kills a game SIGTERM doesn't stop, and launches anyway if it still won't close", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const first = fakeProcess(1);
        spawn.mockReturnValueOnce(first.proc);
        const launched = launch();
        await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1));
        first.print("[Game::Load]");
        await launched;
        first.print("[SpringApp::Kill][8]");

        spawn.mockReturnValueOnce(fakeProcess(2).proc);
        void launch().catch(() => {});
        await vi.advanceTimersByTimeAsync(15_000);
        expect(first.proc.kill).toHaveBeenLastCalledWith();

        await vi.advanceTimersByTimeAsync(5_000);
        expect(first.proc.kill).toHaveBeenLastCalledWith("SIGKILL");
        expect(session.end).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(5_000);
        expect(session.end).toHaveBeenCalled();
        await vi.waitFor(() => expect(beginSession).toHaveBeenCalledTimes(2));
    });

    it("refuses a launch while a game is running", async () => {
        const first = fakeProcess(1);
        spawn.mockReturnValueOnce(first.proc);
        const launched = launch();
        await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1));
        first.print("[Game::Load]");
        await launched;

        await expect(launch()).rejects.toThrow("A game is already running");
        expect(beginSession).toHaveBeenCalledTimes(1);
    });

    it("refuses a launch while another is still being prepared", async () => {
        let contentReady!: () => void;
        ensure.mockReturnValueOnce(new Promise<void>((resolve) => (contentReady = resolve)));
        spawn.mockImplementation(() => {
            throw new Error("spawned");
        });
        const first = launch();

        await expect(launch()).rejects.toThrow("A game is already running");
        contentReady();
        await expect(first).rejects.toThrow("spawned");
        await expect(launch()).rejects.toThrow("spawned");
    });

    it("writes no start script for a launch it refuses", async () => {
        const writeFile = vi.mocked(fs.promises.writeFile);
        writeFile.mockClear();
        let contentReady!: () => void;
        ensure.mockReturnValueOnce(new Promise<void>((resolve) => (contentReady = resolve)));
        spawn.mockImplementation(() => {
            throw new Error("spawned");
        });
        const first = game.launchMission({ engineVersion: "2026.07.04", gameVersion: "Beyond All Reason test-1-abc", script: "[game] { first }", dataDirs: [] });
        await vi.waitFor(() => expect(writeFile).toHaveBeenCalledTimes(1));

        await expect(game.launchScript({ engineVersion: "2025.01.3", gameVersion: "byar:test", script })).rejects.toThrow("A game is already running");
        expect(writeFile).toHaveBeenCalledTimes(1);
        expect(writeFile).toHaveBeenCalledWith(path.join("/state/data", "script.txt"), "[game] { first }");
        contentReady();
        await expect(first).rejects.toThrow("spawned");
    });

    // A child the engine started, such as a crash reporter, can hold its streams open after it exits.
    it("ends the session a while after the process exits if its streams never close", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const first = fakeProcess(1);
        spawn.mockReturnValueOnce(first.proc);
        const launched = launch();
        await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1));
        first.print("[Game::Load]");
        await launched;

        first.proc.emit("exit", 134);
        await vi.advanceTimersByTimeAsync(4_999);
        expect(session.end).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);
        expect(session.end).toHaveBeenCalledTimes(1);
    });

    it("logs the unterminated last line when the streams never close, without closing the game twice", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        const closedWith: (number | null)[] = [];
        game.onGameClosed.add((code) => closedWith.push(code));
        const first = fakeProcess(1);
        spawn.mockReturnValueOnce(first.proc);
        const launched = launch();
        await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1));
        first.print("[Game::Load]\n");
        await launched;
        engineLog.info.mockClear();
        engineLog.error.mockClear();

        first.proc.stderr.emit("data", Buffer.from("hang tail"));
        first.proc.emit("exit", 134);
        first.print("[SpringApp::Kill][8]");
        expect(engineLog.error).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(5_000);
        expect(engineLog.info).toHaveBeenCalledWith("[SpringApp::Kill][8]");
        expect(engineLog.error).toHaveBeenCalledWith("hang tail");
        expect(closedWith).toEqual([134]);
    });
});

describe("GameAPI process state", () => {
    let game: GameAPI;
    let proc: ReturnType<typeof fakeProcess>["proc"];

    beforeEach(() => {
        ensure.mockReset().mockResolvedValue(undefined);
        proc = fakeProcess().proc;
        spawn.mockReset().mockReturnValue(proc);
        game = new GameAPI();
    });

    async function launch() {
        const launched = game.launchScript({ engineVersion: "2025.01.3", gameVersion: "byar:test", script });
        await vi.waitFor(() => expect(spawn).toHaveBeenCalled());

        return launched;
    }

    // e.g. a replay the engine refuses to load: it exits before the game starts.
    it("is not running after the engine exits before the game loads", async () => {
        const launched = launch();
        await vi.waitFor(() => expect(game.isGameRunning()).toBe(true));

        proc.emit("exit", 1);

        await expect(launched).rejects.toThrow("exited with code: 1");
        expect(game.isGameRunning()).toBe(false);
    });

    it("is not running by the time onGameClosed fires after a crash", async () => {
        const runningWhenClosed: boolean[] = [];
        game.onGameClosed.add(() => runningWhenClosed.push(game.isGameRunning()));
        const launched = launch();
        await vi.waitFor(() => expect(game.isGameRunning()).toBe(true));
        proc.stdout.emit("data", "[Game::Load]");
        await launched;

        proc.emit("exit", 134);

        expect(runningWhenClosed).toEqual([false]);
        expect(game.isGameRunning()).toBe(false);
    });

    it("buffers split engine stdout/stderr chunks into complete lines and detects split launch markers", async () => {
        engineLog.info.mockClear();
        engineLog.error.mockClear();
        const launched = launch();
        await vi.waitFor(() => expect(game.isGameRunning()).toBe(true));

        proc.stdout.emit("data", Buffer.from("[t=00:00:01] [Game::"));
        expect(engineLog.info).not.toHaveBeenCalled();

        proc.stdout.emit("data", Buffer.from("Load]\r\n[t=00:00:02] Error: (0) spring.exe "));
        await launched;
        expect(engineLog.info).toHaveBeenCalledTimes(1);
        expect(engineLog.info).toHaveBeenLastCalledWith("[t=00:00:01] [Game::Load]");

        proc.stdout.emit("data", Buffer.from("[0x00007ff64c3283a7]"));
        proc.stderr.emit("data", Buffer.from("fatal crash tail"));
        proc.emit("close", 1);

        expect(engineLog.info).toHaveBeenCalledTimes(2);
        expect(engineLog.info).toHaveBeenLastCalledWith("[t=00:00:02] Error: (0) spring.exe [0x00007ff64c3283a7]");
        expect(engineLog.error).toHaveBeenCalledTimes(1);
        expect(engineLog.error).toHaveBeenLastCalledWith("fatal crash tail");
    });
});
