// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { decodeModoptionValue } from "@shared/startbox-modoptions";
import { fakeEngineSave } from "./fake-engine-save";
import { fakeReplay, gameOver, newFrame, startPlaying } from "./fake-replay";

const paths = vi.hoisted(() => ({ saves: "", devArchive: "", suspended: "", engineSaves: "", replays: "", roots: [] as { source: "custom"; rootId: string; path: string }[] }));
// What a Steam install with the outpost-strike example's engine, game and map would offer.
const launching = vi.hoisted(() => ({
    launchMission: vi.fn(async () => undefined),
    installed: { engine: ["2026.07.04"], game: ["Beyond All Reason test-31820-45ea098"], map: ["Quicksilver Remake 1.24"] } as Record<string, string[]>,
}));

vi.mock("electron", () => ({}));
const ipc = vi.hoisted(() => ({ handlers: new Map<string, (...args: unknown[]) => unknown>() }));
vi.mock("@main/typed-ipc", () => ({ ipcMain: { handle: (channel: string, handler: (...args: unknown[]) => unknown) => ipc.handlers.set(channel, handler) } }));
// app.ts calls app.setPath at module scope, so it can't be imported in a test.
vi.mock("@main/config/app", () => ({
    getContentRoots: () => [{ source: "custom", rootId: "custom", path: path.resolve("tests/fixtures/content") }, ...paths.roots],
    get SAVES_PATH() {
        return paths.saves;
    },
    get DEV_MISSION_ARCHIVE_PATH() {
        return paths.devArchive;
    },
    get SUSPENDED_MISSIONS_PATH() {
        return paths.suspended;
    },
    get ENGINE_SAVES_PATH() {
        return paths.engineSaves;
    },
    get REPLAYS_PATH() {
        return paths.replays;
    },
}));

vi.mock("@main/game/game", () => ({ gameAPI: { launchMission: launching.launchMission } }));
vi.mock("@main/content/content-api", () => ({
    contentAPI: {
        isPresent: ({ type, id }: { type: string; id: string }) => launching.installed[type].includes(id),
        canAcquire: () => false,
        installed: (type: string) => launching.installed[type].map((id) => ({ type, id })),
    },
}));
vi.mock("@main/config/install-defaults", () => ({ getInstallDefaults: () => ({}), getDefaultEngineVersion: () => "2026.07.04" }));

// The real settings service reads its file from the mocked config paths.
const settings = vi.hoisted(() => ({ devMode: false }));
vi.mock("@main/services/settings.service", () => ({ settingsService: { getSettings: () => settings } }));

const { singleplayerService } = await import("@main/services/singleplayer.service");

let suspendedRoot: string;

beforeAll(async () => {
    suspendedRoot = await fs.mkdtemp(path.join(os.tmpdir(), "singleplayer-service-suspended-"));
    paths.suspended = path.join(suspendedRoot, "missions");
    paths.engineSaves = path.join(suspendedRoot, "Saves");
    paths.replays = path.join(suspendedRoot, "demos");
});

afterAll(async () => {
    await fs.rm(suspendedRoot, { recursive: true, force: true });
});

const custom = (id: string) => ({ source: "custom" as const, rootId: "custom", id });

describe("singleplayerService.recordResult", () => {
    beforeAll(async () => {
        paths.saves = await fs.mkdtemp(path.join(os.tmpdir(), "singleplayer-service-"));
    });

    afterAll(async () => {
        await fs.rm(paths.saves, { recursive: true, force: true });
    });

    it("counts a scenario's result under the scenario's own id", async () => {
        const save = await singleplayerService.recordResult("scenario", custom("sample-scenario"), { missionId: "sample-scenario", outcome: "victory" });

        expect(save.plays).toEqual({ "sample-scenario": { victories: 1, failures: 0 } });
    });

    it("refuses a scenario or tutorial result that names another mission, and saves nothing", async () => {
        await expect(singleplayerService.recordResult("tutorial", custom("sample-tutorial"), { missionId: "something-else", outcome: "victory" })).rejects.toThrow(
            expect.objectContaining({ reason: "invalid_result", message: expect.stringMatching(/names mission something-else/) })
        );
        expect(await singleplayerService.readSave("tutorial", custom("sample-tutorial"))).toBeUndefined();
    });

    it("refuses an unknown kind with a clear error", async () => {
        await expect(singleplayerService.recordResult("mission" as never, custom("sample-campaign"), { missionId: "mission01", outcome: "victory" })).rejects.toThrow(
            expect.objectContaining({ reason: "unknown_item", message: expect.stringMatching(/Unknown singleplayer kind "mission"/) })
        );
    });

    it("takes any of the campaign's missions for a campaign", async () => {
        const save = await singleplayerService.recordResult("campaign", custom("sample-campaign"), { missionId: "mission01", outcome: "victory" });

        expect(save.plays).toEqual({ mission01: { victories: 1, failures: 0 } });
    });
});

describe("singleplayer IPC handlers", () => {
    // What main sends the renderer without being asked.
    const send = vi.fn();

    beforeAll(async () => {
        paths.saves = await fs.mkdtemp(path.join(os.tmpdir(), "singleplayer-service-"));
        singleplayerService.registerIpcHandlers({ send } as never);
    });

    afterAll(async () => {
        await fs.rm(paths.saves, { recursive: true, force: true });
    });

    const recordOverIpc = (id: string, missionId: string) => ipc.handlers.get("singleplayer:recordResult")!({}, "scenario", "custom", "custom", id, { missionId, outcome: "victory" });

    it("gives the save written", async () => {
        expect(await recordOverIpc("sample-scenario", "sample-scenario")).toMatchObject({ status: "success", data: { plays: { "sample-scenario": { victories: 1, failures: 0 } } } });
    });

    it("gives the content and the saves as results", async () => {
        expect(await ipc.handlers.get("singleplayer:list")!({})).toMatchObject({
            status: "success",
            data: { scenarios: expect.arrayContaining([expect.objectContaining({ id: "sample-scenario" })]) },
        });
        expect(await ipc.handlers.get("singleplayer:getSaves")!({})).toMatchObject({ status: "success", data: { saves: [{ item: { id: "sample-scenario" } }], unusable: [] } });
    });

    it("names the installed items whose save can't be used, and leaves out a file no installed item's save is kept in", async () => {
        const { saveFileName } = await import("@main/content/singleplayer/saves");
        await fs.writeFile(path.join(paths.saves, saveFileName("tutorial", custom("sample-tutorial"))), "{ not json");
        await fs.writeFile(path.join(paths.saves, saveFileName("campaign", custom("not-installed"))), "{ not json");

        expect(await ipc.handlers.get("singleplayer:getSaves")!({})).toMatchObject({
            status: "success",
            data: { saves: [{ item: { id: "sample-scenario" } }], unusable: [{ kind: "tutorial", ...custom("sample-tutorial") }] },
        });
    });

    it("gives the reason a change was refused as a code, with the error behind it as details", async () => {
        expect(await recordOverIpc("no-such-scenario", "no-such-scenario")).toEqual({ status: "failed", reason: "unknown_item", details: expect.stringMatching(/No scenario no-such-scenario/) });
    });

    it("starts an item's progress, and refuses for one that isn't there", async () => {
        const startOverIpc = (kind: string, id: string) => ipc.handlers.get("singleplayer:startSave")!({}, kind, "custom", "custom", id);

        expect(await startOverIpc("tutorial", "combat")).toMatchObject({ status: "success", data: { item: { kind: "tutorial", id: "combat" }, plays: {} } });
        expect(await startOverIpc("campaign", "no-such-campaign")).toMatchObject({ status: "failed", reason: "unknown_item" });
        await ipc.handlers.get("singleplayer:deleteSave")!({}, "tutorial", "custom", "custom", "combat");
    });

    const setDifficultyOverIpc = (kind: string, id: string, difficulty: string) => ipc.handlers.get("singleplayer:setDifficulty")!({}, kind, "custom", "custom", id, difficulty);

    it("saves a difficulty the item offers", async () => {
        expect(await setDifficultyOverIpc("campaign", "sample-campaign", "Story")).toMatchObject({ status: "success", data: { difficulty: "Story" } });
    });

    // The combat tutorial offers Easy, Medium and Hard only.
    it("refuses a difficulty the item doesn't offer, and saves nothing", async () => {
        expect(await setDifficultyOverIpc("tutorial", "combat", "Story")).toEqual({
            status: "failed",
            reason: "invalid_difficulty",
            details: expect.stringMatching(/does not offer difficulty "Story"/),
        });
        expect(await singleplayerService.readSave("tutorial", custom("combat"))).toBeUndefined();
    });

    describe("launching", () => {
        const sdz = path.resolve("tests/fixtures/content-sdz");
        const launchOverIpc = (kind: string, rootId: string, id: string, missionId?: string, chosenVersions?: unknown) =>
            ipc.handlers.get("singleplayer:launch")!({}, kind, "custom", rootId, id, missionId, "Commander", chosenVersions);

        beforeAll(async () => {
            paths.roots = [{ source: "custom", rootId: "sdz", path: sdz }];
            await ipc.handlers.get("singleplayer:list")!({});
        });

        afterAll(() => {
            paths.roots = [];
        });

        it("launches the outpost-strike example from its folder, as its mutator, on the engine and game it depends on", async () => {
            launching.launchMission.mockClear();

            expect(await launchOverIpc("scenario", "sdz", "outpost-strike")).toEqual({ status: "success", data: undefined });
            expect(launching.launchMission).toHaveBeenCalledWith({
                engineVersion: "2026.07.04",
                gameVersion: "Beyond All Reason test-31820-45ea098",
                mapSpringName: "Quicksilver Remake 1.24",
                script: expect.stringContaining("gametype=bar-scenario-outpost-strike 1.0;"),
                dataDirs: [path.join(sdz, "scenarios", "outpost-strike")],
                onProcessClosed: expect.any(Function),
            });
        });

        it("gives the reason a launch was refused as a code", async () => {
            expect(await launchOverIpc("scenario", "custom", "sample-scenario")).toEqual({
                status: "failed",
                reason: "no_archive",
                details: expect.stringMatching(/scenario sample-scenario has no mission archive/),
            });
            expect(await launchOverIpc("campaign", "custom", "sample-campaign", "no-such-mission")).toEqual({
                status: "failed",
                reason: "unknown_item",
                details: expect.stringMatching(/mission no-such-mission/),
            });
        });

        const outpostStrike = { source: "custom" as const, rootId: "sdz", id: "outpost-strike" };
        const launchedOptions = () => {
            const calls = launching.launchMission.mock.calls as unknown as [{ script: string }][];
            return decodeModoptionValue(/missionoptions=([^;]*);/.exec(calls.at(-1)![0].script)?.[1]);
        };
        const writeSave = async (text: string) => {
            const { saveFileName } = await import("@main/content/singleplayer/saves");
            await fs.writeFile(path.join(paths.saves, saveFileName("scenario", outpostStrike)), text);
        };

        // outpost-strike offers every difficulty, with Story as its default.
        it("launches at the scenario's default difficulty until the player chooses one", async () => {
            expect(await launchOverIpc("scenario", "sdz", "outpost-strike")).toMatchObject({ status: "success" });
            expect(await launchedOptions()).toEqual({ entryPoint: "scenarios/outpost-strike/mission.lua", difficulty: "Story" });

            await ipc.handlers.get("singleplayer:setDifficulty")!({}, "scenario", "custom", "sdz", "outpost-strike", "Hard");
            expect(await launchOverIpc("scenario", "sdz", "outpost-strike")).toMatchObject({ status: "success" });
            expect(await launchedOptions()).toEqual({ entryPoint: "scenarios/outpost-strike/mission.lua", difficulty: "Hard" });
        });

        it("refuses to launch when the save couldn't take the result, so the mission isn't played for nothing", async () => {
            launching.launchMission.mockClear();
            try {
                await writeSave("{ not json");
                expect(await launchOverIpc("scenario", "sdz", "outpost-strike")).toMatchObject({ status: "failed", reason: "save_unusable" });

                await writeSave(JSON.stringify({ formatVersion: 1, saveVersion: 2, item: { kind: "scenario", ...outpostStrike }, plays: {}, recent: [] }));
                expect(await launchOverIpc("scenario", "sdz", "outpost-strike")).toEqual({
                    status: "failed",
                    reason: "save_version_newer",
                    details: expect.stringMatching(/save version 2 of this content, newer than the 1 installed/),
                });
                expect(launching.launchMission).not.toHaveBeenCalled();
            } finally {
                await ipc.handlers.get("singleplayer:deleteSave")!({}, "scenario", "custom", "sdz", "outpost-strike");
            }
        });

        describe("with an engine and game chosen in dev mode", () => {
            const OTHER_GAME = "Beyond All Reason test-28000-aaaaaaa";
            const installedGames = launching.installed.game;

            beforeAll(async () => {
                paths.devArchive = await fs.mkdtemp(path.join(os.tmpdir(), "dev-mission-archive-"));
                launching.installed.game = [...installedGames, OTHER_GAME];
                settings.devMode = true;
            });

            afterAll(async () => {
                settings.devMode = false;
                launching.installed.game = installedGames;
                await fs.rm(paths.devArchive, { recursive: true, force: true });
            });

            it("launches a renamed copy of the archive that depends on the chosen game, beside the item's folder", async () => {
                const { run7za } = await import("@main/content/singleplayer/mission-archive");
                const { readModInfo } = await import("@main/content/singleplayer/modinfo");
                launching.launchMission.mockClear();

                expect(await launchOverIpc("scenario", "sdz", "outpost-strike", undefined, { gameVersion: OTHER_GAME })).toEqual({ status: "success", data: undefined });
                expect(launching.launchMission).toHaveBeenCalledWith(
                    expect.objectContaining({
                        engineVersion: "2026.07.04",
                        gameVersion: OTHER_GAME,
                        script: expect.stringContaining("gametype=bar-scenario-outpost-strike-dev 1.0;"),
                        dataDirs: [path.join(sdz, "scenarios", "outpost-strike"), paths.devArchive],
                    })
                );

                const copy = path.join(paths.devArchive, "games", "bar-scenario-outpost-strike-dev.sdz");
                const modInfo = await run7za(["e", "-so", copy, "modinfo.lua"]);
                expect("stdout" in modInfo && readModInfo(modInfo.stdout)).toEqual({ modInfo: { name: "bar-scenario-outpost-strike-dev", version: "1.0", depend: [OTHER_GAME] } });
                const listing = await run7za(["l", "-ba", copy]);
                expect("stdout" in listing && listing.stdout.toString()).toMatch(/scenarios[\\/]outpost-strike[\\/]mission\.lua/);
            });

            it("launches the archive itself when the chosen game is the one it depends on", async () => {
                launching.launchMission.mockClear();

                expect(await launchOverIpc("scenario", "sdz", "outpost-strike", undefined, { engineVersion: "2026.07.04", gameVersion: installedGames[0] })).toMatchObject({ status: "success" });
                expect(launching.launchMission).toHaveBeenCalledWith(
                    expect.objectContaining({ script: expect.stringContaining("gametype=bar-scenario-outpost-strike 1.0;"), dataDirs: [path.join(sdz, "scenarios", "outpost-strike")] })
                );
            });

            it("refuses a choice outside dev mode, or one that isn't a version", async () => {
                expect(await launchOverIpc("scenario", "sdz", "outpost-strike", undefined, { engineVersion: 7 })).toMatchObject({ status: "failed", reason: "launch_failed" });
                settings.devMode = false;
                try {
                    expect(await launchOverIpc("scenario", "sdz", "outpost-strike", undefined, { gameVersion: OTHER_GAME })).toEqual({
                        status: "failed",
                        reason: "launch_failed",
                        details: expect.stringMatching(/Only dev mode/),
                    });
                } finally {
                    settings.devMode = true;
                }
            });
        });

        it("refuses when the install lacks the game the archive depends on", async () => {
            const games = launching.installed.game;
            launching.installed.game = ["Beyond All Reason test-1-abc"];
            try {
                expect(await launchOverIpc("scenario", "sdz", "outpost-strike")).toMatchObject({ status: "failed", reason: "no_engine_and_game" });
            } finally {
                launching.installed.game = games;
            }
        });

        type Launched = { engineVersion: string; gameVersion: string; script: string; onProcessClosed: () => void };
        const lastLaunch = () => (launching.launchMission.mock.calls.at(-1) as unknown as [Launched])[0];

        describe("the result of a game", () => {
            const ended = () => send.mock.calls.filter(([channel]) => channel === "singleplayer:missionEnded").map(([, sent]) => sent);
            const item = { kind: "scenario", ...outpostStrike };
            // Long enough for a closed game's files to have been read, where nothing is to come of it.
            const settled = () => new Promise((resolve) => setTimeout(resolve, 100));

            // Plays outpost-strike: the engine writes its replay, with the script it was launched with, as it exits.
            // The player's allyteam is the first, 0.
            async function play(...ending: ReturnType<typeof gameOver>[]) {
                expect(await launchOverIpc("scenario", "sdz", "outpost-strike")).toMatchObject({ status: "success" });
                const launched = lastLaunch();
                await fs.mkdir(paths.replays, { recursive: true });
                await fs.writeFile(path.join(paths.replays, "20261123_185816_Quicksilver Remake 1.24_2026.07.04.barreplay"), fakeReplay(launched.script, [startPlaying(20), newFrame(21), ...ending]));

                return launched;
            }

            beforeEach(() => send.mockClear());

            afterEach(async () => {
                await fs.rm(paths.replays, { recursive: true, force: true });
            });

            it("tells the renderer a game the player won, or lost, with how long the mission took", async () => {
                (await play(gameOver(320, [0]))).onProcessClosed();
                await vi.waitFor(() => expect(ended()).toEqual([{ item, missionId: "outpost-strike", result: { outcome: "victory", durationMs: 300_000 } }]));

                send.mockClear();
                (await play(gameOver(80, [1]))).onProcessClosed();
                await vi.waitFor(() => expect(ended()).toEqual([{ item, missionId: "outpost-strike", result: { outcome: "failure", durationMs: 60_000 } }]));
            });

            it("tells the renderer a game the player quit has closed, with no result, and records nothing", async () => {
                (await play()).onProcessClosed();
                await vi.waitFor(() => expect(ended()).toEqual([{ item, missionId: "outpost-strike" }]));
                expect(await singleplayerService.readSave("scenario", outpostStrike)).toBeUndefined();
            });

            it("tells the renderer nothing of a game that failed to start, which the launch reports", async () => {
                launching.launchMission.mockImplementationOnce((async ({ onProcessClosed }: Launched) => {
                    onProcessClosed();
                    throw new Error("Game process exited with code: 1");
                }) as never);

                expect(await launchOverIpc("scenario", "sdz", "outpost-strike")).toMatchObject({ status: "failed", reason: "launch_failed" });
                await settled();
                expect(ended()).toEqual([]);
            });

            it("says nothing of a game with no result that closes after another was launched, but still gives a result", async () => {
                const first = await play();
                await play();
                first.onProcessClosed();
                await settled();
                expect(ended()).toEqual([]);

                const earlier = await play(gameOver(320, [0]));
                await launchOverIpc("scenario", "sdz", "outpost-strike");
                earlier.onProcessClosed();
                await vi.waitFor(() => expect(ended()).toEqual([{ item, missionId: "outpost-strike", result: { outcome: "victory", durationMs: 300_000 } }]));
            });

            it("keeps a game that closes with no result the one on screen when a launch after it was refused", async () => {
                const running = await play();
                launching.launchMission.mockRejectedValueOnce(new Error("A game is already running"));
                expect(await launchOverIpc("scenario", "sdz", "outpost-strike")).toMatchObject({ status: "failed" });

                running.onProcessClosed();
                await vi.waitFor(() => expect(ended()).toEqual([{ item, missionId: "outpost-strike" }]));
            });
        });

        describe("saved games", () => {
            const getSuspended = () => ipc.handlers.get("singleplayer:getSuspended")!({});
            const continueOverIpc = () => ipc.handlers.get("singleplayer:continueMission")!({}, "scenario", "custom", "sdz", "outpost-strike");

            // Plays outpost-strike and saves part way: the engine writes the save with the script it was launched
            // with, under a name the player chose, and then the game closes.
            async function playAndSave() {
                expect(await launchOverIpc("scenario", "sdz", "outpost-strike")).toMatchObject({ status: "success" });
                const launched = lastLaunch();
                await fs.mkdir(paths.engineSaves, { recursive: true });
                await fs.writeFile(path.join(paths.engineSaves, "20261123_185816.ssf"), fakeEngineSave(launched.engineVersion, launched.script, "Quicksilver Remake 1.24", 1024));
                launched.onProcessClosed();
                await vi.waitFor(async () => expect(await getSuspended()).toMatchObject({ status: "success", data: [expect.anything()] }));
            }

            afterEach(async () => {
                await ipc.handlers.get("singleplayer:deleteSave")!({}, "scenario", "custom", "sdz", "outpost-strike");
            });

            it("keeps the save made in the game, and continues it on the engine and game it was played on, as the player it was played as", async () => {
                await playAndSave();
                expect(await getSuspended()).toEqual({
                    status: "success",
                    data: [{ item: { kind: "scenario", ...outpostStrike }, missionId: "outpost-strike", savedAt: expect.any(String) }],
                });

                expect(await continueOverIpc()).toEqual({ status: "success", data: undefined });
                expect(lastLaunch()).toMatchObject({
                    engineVersion: "2026.07.04",
                    gameVersion: "Beyond All Reason test-31820-45ea098",
                    script: expect.stringMatching(/savefile=.*\/missions\/scenario-[0-9a-f]{32}\.ssf;[\s\S]*myplayername=Commander;/),
                });
                // Quitting without saving again leaves it to be continued from the same point.
                expect(await getSuspended()).toMatchObject({ data: [expect.anything()] });
            });

            it("discards it when the scenario is played from the start, or a result is recorded for it", async () => {
                await playAndSave();
                expect(await launchOverIpc("scenario", "sdz", "outpost-strike")).toMatchObject({ status: "success" });
                expect(await getSuspended()).toEqual({ status: "success", data: [] });

                await playAndSave();
                await ipc.handlers.get("singleplayer:recordResult")!({}, "scenario", "custom", "sdz", "outpost-strike", { missionId: "outpost-strike", outcome: "victory" });
                expect(await getSuspended()).toEqual({ status: "success", data: [] });
            });

            it("keeps it when the scenario couldn't be played from the start", async () => {
                await playAndSave();
                launching.launchMission.mockRejectedValueOnce(new Error("A game is already running"));

                expect(await launchOverIpc("scenario", "sdz", "outpost-strike")).toMatchObject({ status: "failed", reason: "launch_failed" });

                expect(await getSuspended()).toMatchObject({ data: [{ missionId: "outpost-strike" }] });
            });

            it("won't continue it on an install without the engine it was played on", async () => {
                await playAndSave();
                const engines = launching.installed.engine;
                launching.installed.engine = ["2026.11.04"];
                try {
                    expect(await getSuspended()).toMatchObject({ data: [{ unusable: "engine_unavailable" }] });
                    launching.launchMission.mockClear();
                    expect(await continueOverIpc()).toMatchObject({ status: "failed", reason: "suspended_unusable" });
                    expect(launching.launchMission).not.toHaveBeenCalled();
                } finally {
                    launching.installed.engine = engines;
                }
            });
        });
    });
});
