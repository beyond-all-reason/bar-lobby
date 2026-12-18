// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAllSaves, deleteSave, moveLegacySaves, readSave, readSaves, recordResult as recordWith, saveFileName, setDifficulty, startSave } from "@main/content/singleplayer/saves";
import { applyResult } from "@shared/content/campaign-progress";
import { type ReportedResult, SAVE_LIMITS, type SingleplayerSave } from "@shared/content/save";
import type { CampaignConfig } from "@shared/content/schema/campaign-config";
import type { SingleplayerKind } from "@shared/content/singleplayer";
import sampleCampaign from "../../fixtures/content/campaigns/sample-campaign/campaignConfig.json";
import type { SingleplayerItemRef } from "@shared/content/singleplayer";

const official: SingleplayerItemRef = { source: "official", rootId: "official", id: "sample-campaign" };
const custom: SingleplayerItemRef = { source: "custom", rootId: "custom", id: "sample-campaign" };

// The service applies a campaign's own rules to its results, so these tests do too, with the sample campaign's.
const recordResult = (dir: string, kind: SingleplayerKind, ref: SingleplayerItemRef, result: ReportedResult, saveVersion = 1) =>
    kind === "campaign"
        ? recordWith(dir, kind, ref, result, saveVersion, (progress, reported) => applyResult(sampleCampaign as CampaignConfig, progress, reported))
        : recordWith(dir, kind, ref, result, saveVersion);

let dir: string;

beforeEach(async () => {
    dir = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "bar-saves-")), "saves");
});

afterEach(async () => {
    await fs.rm(path.dirname(dir), { recursive: true, force: true });
});

const files = async () => (await fs.readdir(dir).catch(() => [])).sort();
const fileOf = (name: string) => path.join(dir, name);

type SaveItem = SingleplayerSave["item"];

const deletingAll = async () => {
    const deleted: SaveItem[] = [];
    await deleteAllSaves(dir, (item) => deleted.push(item));
    return deleted;
};

describe("singleplayer saves", () => {
    it("writes nothing until the first result, then one file named by the item's hash", async () => {
        expect(await readSaves(dir)).toEqual({ saves: [], problems: [] });
        expect(await readSave(dir, "campaign", official)).toBeUndefined();

        const save = await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });

        expect(await files()).toEqual([saveFileName("campaign", official)]);
        expect(saveFileName("campaign", official)).toMatch(/^campaign-[0-9a-f]{32}\.json$/);
        expect(save).toMatchObject({
            formatVersion: 1,
            item: { kind: "campaign", ...official },
            plays: { mission01: { victories: 1, failures: 0 } },
            campaign: { unlocked: ["mission01", "mission02"], removed: ["tutorial"], prerequisitesMet: [], variables: {} },
            recent: [{ missionId: "mission01", outcome: "victory" }],
        });
        expect(Date.parse(save.recent[0].at)).not.toBeNaN();
        expect(await readSave(dir, "campaign", official)).toEqual(save);
        expect((await readSaves(dir)).saves).toEqual([save]);
    });

    it("keeps items apart that share an id across kinds, sources and roots", async () => {
        const items = [
            ["campaign", official],
            ["campaign", custom],
            ["tutorial", official],
            ["campaign", { source: "custom", rootId: "123456", id: "sample-campaign" }],
        ] as const;
        for (const [kind, ref] of items) {
            await recordResult(dir, kind, ref, { missionId: "mission01", outcome: "victory" });
        }

        expect(await files()).toHaveLength(items.length);
        expect((await readSaves(dir)).saves.map((save) => save.item)).toHaveLength(items.length);
    });

    // Windows file names ignore case, and ids are folder names that may differ only in case on Linux.
    it("gives ids that differ only in case different file names", () => {
        const lower = saveFileName("campaign", { ...custom, id: "campaign" });
        const upper = saveFileName("campaign", { ...custom, id: "Campaign" });

        expect(lower).not.toBe(upper);
        expect([lower, upper].map((name) => name.toLowerCase())).toEqual([lower, upper]);
    });

    it("keeps results recorded close together, in order", async () => {
        await Promise.all(["mission01", "mission02", "missionA"].map((missionId) => recordResult(dir, "campaign", official, { missionId, outcome: "victory" })));

        const save = await readSave(dir, "campaign", official);
        expect(save?.recent.map((result) => result.missionId)).toEqual(["mission01", "mission02", "missionA"]);
        expect(Object.keys(save?.plays ?? {})).toEqual(["mission01", "mission02", "missionA"]);
    });

    it("keeps fields it doesn't know when adding a result", async () => {
        await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });
        const file = fileOf(saveFileName("campaign", official));
        const written = JSON.parse(await fs.readFile(file, "utf8"));
        written.newerField = { kept: true };
        written.recent[0].players = 2;
        await fs.writeFile(file, JSON.stringify(written));

        const save = await recordResult(dir, "campaign", official, { missionId: "mission02", outcome: "failure" });

        expect(save).toMatchObject({ newerField: { kept: true }, recent: [{ players: 2 }, { missionId: "mission02" }] });
        expect(JSON.parse(await fs.readFile(file, "utf8"))).toEqual(save);
    });

    it("saves the campaign's merged variables, and the reported ones in the recent results", async () => {
        await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory", variables: { gone: "soon" } });
        const save = await recordResult(dir, "campaign", official, { missionId: "mission02", outcome: "failure", variables: { lives: 2, hero: "alice", veteran: true, gone: null } });

        expect(save.campaign?.variables).toEqual({ lives: 2, hero: "alice", veteran: true });
        expect(save.recent[1].variables).toEqual({ lives: 2, hero: "alice", veteran: true, gone: null });
    });

    it("keeps only the latest results, and a scenario's plays as counts", async () => {
        for (let i = 0; i < SAVE_LIMITS.recentResults + 5; i++) {
            await recordResult(dir, "scenario", custom, { missionId: custom.id, outcome: i % 2 === 0 ? "victory" : "failure" });
        }
        const save = await readSave(dir, "scenario", custom);

        expect(save?.recent).toHaveLength(SAVE_LIMITS.recentResults);
        expect(save?.plays).toEqual({ [custom.id]: { victories: 13, failures: 12 } });
        expect(save?.campaign).toBeUndefined();
    });

    describe("save versions", () => {
        it("records the content's save version on a new save", async () => {
            expect((await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" })).saveVersion).toBe(1);
            expect((await recordResult(dir, "campaign", custom, { missionId: "mission01", outcome: "victory" }, 2)).saveVersion).toBe(2);
        });

        it("refuses a result for a save started under another version, and leaves it alone", async () => {
            await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" }, 2);
            const file = fileOf(saveFileName("campaign", official));
            const before = await fs.readFile(file, "utf8");

            await expect(recordResult(dir, "campaign", official, { missionId: "mission02", outcome: "victory" }, 3)).rejects.toThrow(
                expect.objectContaining({ reason: "save_version_older", message: expect.stringMatching(/Start over/) })
            );
            await expect(recordResult(dir, "campaign", official, { missionId: "mission02", outcome: "victory" }, 1)).rejects.toThrow(
                expect.objectContaining({ reason: "save_version_newer", message: expect.stringMatching(/newer than the 1 installed/) })
            );

            expect(await fs.readFile(file, "utf8")).toBe(before);
        });

        it("starts a save at the new version once the old one is deleted", async () => {
            await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });
            await deleteSave(dir, "campaign", official);

            const save = await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" }, 2);

            expect(save).toMatchObject({ saveVersion: 2, plays: { mission01: { victories: 1, failures: 0 } } });
        });
    });

    describe("difficulty", () => {
        it("creates the save when chosen before the first result", async () => {
            const save = await setDifficulty(dir, "scenario", official, "Hard");

            expect(save).toMatchObject({ formatVersion: 1, saveVersion: 1, item: { kind: "scenario", ...official }, plays: {}, recent: [], difficulty: "Hard" });
            expect(await readSave(dir, "scenario", official)).toEqual(save);
        });

        it("replaces the choice, and keeps it and the progress through results", async () => {
            await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });
            await setDifficulty(dir, "campaign", official, "Easy");
            await setDifficulty(dir, "campaign", official, "Story");
            await recordResult(dir, "campaign", official, { missionId: "mission02", outcome: "failure" });

            expect(await readSave(dir, "campaign", official)).toMatchObject({
                difficulty: "Story",
                plays: { mission01: { victories: 1, failures: 0 }, mission02: { victories: 0, failures: 1 } },
            });
        });

        it("refuses for a save started under another version, and leaves it alone", async () => {
            await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" }, 2);
            const file = fileOf(saveFileName("campaign", official));
            const before = await fs.readFile(file, "utf8");

            await expect(setDifficulty(dir, "campaign", official, "Hard", 3)).rejects.toThrow(expect.objectContaining({ reason: "save_version_older" }));
            await expect(setDifficulty(dir, "campaign", official, "Hard", 1)).rejects.toThrow(expect.objectContaining({ reason: "save_version_newer" }));

            expect(await fs.readFile(file, "utf8")).toBe(before);
        });

        it("refuses for a save it can't use, and leaves it alone", async () => {
            const file = fileOf(saveFileName("scenario", official));
            await fs.mkdir(dir, { recursive: true });
            await fs.writeFile(file, "{ half");

            await expect(setDifficulty(dir, "scenario", official, "Hard")).rejects.toThrow(expect.objectContaining({ reason: "save_unusable" }));
            expect(await fs.readFile(file, "utf8")).toBe("{ half");
        });

        // So a save synced from a client that knows more difficulties is still read.
        it("reads a save whose difficulty this client doesn't know", async () => {
            await recordResult(dir, "scenario", official, { missionId: "sample-campaign", outcome: "victory" });
            const file = fileOf(saveFileName("scenario", official));
            await fs.writeFile(file, JSON.stringify({ ...JSON.parse(await fs.readFile(file, "utf8")), difficulty: "nightmare" }));

            expect(await readSave(dir, "scenario", official)).toMatchObject({ difficulty: "nightmare" });
        });
    });

    it("gives no saves for a folder that isn't there, but throws for one that can't be listed", async () => {
        expect(await readSaves(path.join(dir, "none"))).toEqual({ saves: [], problems: [] });

        await fs.mkdir(dir, { recursive: true });
        const file = path.join(dir, "a-file");
        await fs.writeFile(file, "");
        await expect(readSaves(file)).rejects.toThrow(expect.objectContaining({ code: "ENOTDIR" }));
    });

    describe("startSave", () => {
        it("creates a save with nothing played, for the content's save version", async () => {
            const save = await startSave(dir, "campaign", official, 2);

            expect(save).toEqual({ formatVersion: 1, saveVersion: 2, item: { kind: "campaign", ...official }, plays: {}, recent: [] });
            expect(await readSave(dir, "campaign", official)).toEqual(save);
        });

        it("gives the save there already is, and leaves it alone", async () => {
            await setDifficulty(dir, "campaign", official, "Hard");
            const played = await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });

            expect(await startSave(dir, "campaign", official)).toEqual(played);
            expect(await readSave(dir, "campaign", official)).toEqual(played);
        });

        it("refuses for a save started under another version or that it can't use, and leaves it alone", async () => {
            await startSave(dir, "campaign", official, 1);
            await expect(startSave(dir, "campaign", official, 2)).rejects.toThrow(expect.objectContaining({ reason: "save_version_older" }));

            const file = fileOf(saveFileName("campaign", official));
            await fs.writeFile(file, "{ half");
            await expect(startSave(dir, "campaign", official)).rejects.toThrow(expect.objectContaining({ reason: "save_unusable" }));
            expect(await fs.readFile(file, "utf8")).toBe("{ half");
        });
    });

    describe("a save this client can't use", () => {
        const cases: [string, (file: string) => Promise<void>, RegExp][] = [
            [
                "a newer format version",
                async (file) => {
                    const written = JSON.parse(await fs.readFile(file, "utf8"));
                    await fs.writeFile(file, JSON.stringify({ ...written, formatVersion: 99 }));
                },
                /newer client/,
            ],
            ["bad JSON", (file) => fs.writeFile(file, "{ half a save"), /Not valid JSON/],
            [
                "another item's save",
                async (file) => {
                    const written = JSON.parse(await fs.readFile(file, "utf8"));
                    await fs.writeFile(file, JSON.stringify({ ...written, item: { ...written.item, source: "custom", rootId: "custom" } }));
                },
                /belongs in another file/,
            ],
            ["a schema violation", (file) => fs.writeFile(file, JSON.stringify({ formatVersion: 1, item: { kind: "campaign", ...official }, plays: "lots", recent: [] })), /plays/],
        ];

        it.each(cases)("is reported, left alone and not added to: %s", async (_, spoil, message) => {
            await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });
            const file = fileOf(saveFileName("campaign", official));
            await spoil(file);
            const before = await fs.readFile(file, "utf8");

            const read = await readSaves(dir);
            expect(read.saves).toEqual([]);
            expect(read.problems).toEqual([{ path: file, severity: "error", message: expect.stringMatching(message) }]);
            await expect(readSave(dir, "campaign", official)).rejects.toThrow(message);
            await expect(recordResult(dir, "campaign", official, { missionId: "mission02", outcome: "victory" })).rejects.toThrow(
                expect.objectContaining({ reason: "save_unusable", message: expect.stringMatching(/Delete the save/) })
            );

            expect(await fs.readFile(file, "utf8")).toBe(before);
        });

        it("is removed by deleting the save", async () => {
            await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });
            await fs.writeFile(fileOf(saveFileName("campaign", official)), "{ half a save");

            await deleteSave(dir, "campaign", official);

            expect(await files()).toEqual([]);
            expect((await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" })).plays).toEqual({ mission01: { victories: 1, failures: 0 } });
        });
    });

    it("deletes one item's save only, and deleting a missing save does nothing", async () => {
        await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });
        await recordResult(dir, "campaign", custom, { missionId: "mission01", outcome: "victory" });

        await deleteSave(dir, "campaign", official);
        await deleteSave(dir, "tutorial", official);

        expect(await files()).toEqual([saveFileName("campaign", custom)]);
    });

    it("deletes every save, unreadable ones and temp files too, and names the readable ones", async () => {
        await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });
        await recordResult(dir, "tutorial", custom, { missionId: "sample-campaign", outcome: "victory" });
        await fs.writeFile(fileOf("campaign-0123456789abcdef0123456789abcdef.json"), "{ half a save");
        await fs.writeFile(fileOf(`${saveFileName("scenario", custom)}.tmp`), "{ half");
        await fs.writeFile(fileOf("notes.txt"), "kept");

        const deleted = await deletingAll();

        expect(deleted).toEqual(
            expect.arrayContaining([
                { kind: "campaign", ...official },
                { kind: "tutorial", ...custom },
            ])
        );
        expect(deleted).toHaveLength(2);
        expect(await files()).toEqual(["notes.txt"]);
    });

    it("names each save it deleted before a later delete fails", async () => {
        await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });
        await recordResult(dir, "campaign", custom, { missionId: "mission01", outcome: "victory" });
        const rm = fs.rm;
        let calls = 0;
        vi.spyOn(fs, "rm").mockImplementation((...args) => (++calls === 2 ? Promise.reject(new Error("EBUSY")) : rm(...args)));

        const deleted: SaveItem[] = [];
        await expect(deleteAllSaves(dir, (item) => deleted.push(item))).rejects.toThrow("EBUSY");
        vi.restoreAllMocks();

        expect(deleted).toHaveLength(1);
        expect(await files()).toHaveLength(1);
        expect(await files()).not.toContain(saveFileName(deleted[0].kind, deleted[0]));
    });

    it("deletes nothing when there are no saves", async () => {
        expect(await deletingAll()).toEqual([]);
    });

    it("ignores files that aren't saves", async () => {
        await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });
        await fs.writeFile(fileOf("notes.txt"), "hello");
        await fs.writeFile(fileOf(`${saveFileName("campaign", custom)}.tmp`), "{ half");

        expect(await readSaves(dir)).toMatchObject({ saves: [{ item: official }], problems: [] });
    });

    describe("variable limits", () => {
        const record = (variables: Record<string, unknown>) => recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory", variables } as never);

        it("refuses a key that is empty or too long", async () => {
            await expect(record({ "": 1 })).rejects.toThrow(expect.objectContaining({ reason: "invalid_result", message: expect.stringMatching(/Invalid result/) }));
            await expect(record({ ["k".repeat(SAVE_LIMITS.variableKeyLength + 1)]: 1 })).rejects.toThrow(/Invalid result/);
        });

        it("refuses a string that is too long, or a value that isn't a string, number or boolean", async () => {
            await expect(record({ story: "s".repeat(SAVE_LIMITS.variableStringLength + 1) })).rejects.toThrow(/Invalid result/);
            await expect(record({ list: [1, 2] })).rejects.toThrow(/Invalid result/);
            await expect(record({ nothing: Number.NaN })).rejects.toThrow(/Invalid result/);
        });

        it("refuses more variables than allowed, counted after merging", async () => {
            const many = (from: number, count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`v${from + i}`, i]));
            await record(many(0, SAVE_LIMITS.variableCount));
            // Replacing a saved key doesn't add to the count.
            await record({ v0: "again" });

            await expect(record({ extra: 1 })).rejects.toThrow(expect.objectContaining({ reason: "invalid_result", message: expect.stringMatching(/more than the 256 allowed/) }));
            expect(await files()).toHaveLength(1);
            expect((await readSave(dir, "campaign", official))?.recent).toHaveLength(2);
        });

        // Strings just under the length limit, enough of them to pass the byte limit.
        const big = (from: number, count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`b${from + i}`, "s".repeat(SAVE_LIMITS.variableStringLength)]));
        const overBytes = Math.ceil(SAVE_LIMITS.variablesBytes / SAVE_LIMITS.variableStringLength);

        it("refuses a result whose variables are too many bytes", async () => {
            await expect(record(big(0, overBytes))).rejects.toThrow(expect.objectContaining({ reason: "invalid_result", message: expect.stringMatching(/bytes of variables reported/) }));
            expect(await files()).toHaveLength(0);
        });

        it("refuses a result that leaves the saved variables too many bytes, counted after merging", async () => {
            const half = Math.ceil(overBytes / 2);
            await record(big(0, half));
            // Replacing saved keys doesn't add to the size.
            await record(big(0, half));

            await expect(record(big(half, half))).rejects.toThrow(expect.objectContaining({ reason: "invalid_result", message: expect.stringMatching(/bytes of variables saved/) }));
            expect((await readSave(dir, "campaign", official))?.recent).toHaveLength(2);
        });

        it("counts bytes, not characters", async () => {
            // Three UTF-8 bytes each, so the same number of characters as above, under the string limit, passes the byte limit.
            const wide = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`w${i}`, "€".repeat(SAVE_LIMITS.variableStringLength / 2)]));
            await expect(record(wide(Math.ceil(overBytes / 1.5)))).rejects.toThrow(/bytes of variables reported/);
        });
    });
});

describe("moving saves into the first profile", () => {
    // `dir` is <tmp>/saves, as before profiles; the profile folder sits beside it.
    const profileDir = () => path.join(path.dirname(dir), "profile", "singleplayer");

    it("moves the legacy folder, saves and all, into the profile", async () => {
        const save = await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });

        expect(await moveLegacySaves(dir, profileDir())).toBe("moved");
        expect(await fs.stat(dir).catch(() => undefined)).toBeUndefined();
        expect(await readSave(profileDir(), "campaign", official)).toEqual(save);
    });

    it("does nothing when there is no legacy folder, including when it was already moved", async () => {
        expect(await moveLegacySaves(dir, profileDir())).toBe("nothing-to-move");
        expect(await fs.stat(profileDir()).catch(() => undefined)).toBeUndefined();

        await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });
        await moveLegacySaves(dir, profileDir());

        expect(await moveLegacySaves(dir, profileDir())).toBe("nothing-to-move");
    });

    it("leaves both folders alone when both exist", async () => {
        const legacy = await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });
        const current = await recordResult(profileDir(), "campaign", custom, { missionId: "mission01", outcome: "victory" });

        expect(await moveLegacySaves(dir, profileDir())).toBe("both-present");
        expect(await readSaves(dir)).toEqual({ saves: [legacy], problems: [] });
        expect(await readSaves(profileDir())).toEqual({ saves: [current], problems: [] });
    });

    it("reports a failure instead of throwing", async () => {
        await recordResult(dir, "campaign", official, { missionId: "mission01", outcome: "victory" });
        const blocker = path.join(path.dirname(dir), "file");
        await fs.writeFile(blocker, "");

        expect(await moveLegacySaves(dir, path.join(blocker, "singleplayer"))).toEqual({ failed: expect.any(String) });
        expect(await readSave(dir, "campaign", official)).toBeDefined();
    });
});
