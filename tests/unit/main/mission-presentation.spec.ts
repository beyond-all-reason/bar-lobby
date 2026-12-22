// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseCampaignPresentationFile, parseMissionPresentationFile, PRESENTATION_FILE_MAX_BYTES, readMissionPresentations } from "@main/config/mission-presentation";
import { toBarUrl } from "@shared/bar-url";
import { PRESENTATION_LIMITS } from "@shared/mission-presentation";

const PACK = path.resolve(__dirname, "../../fixtures/branding-pack");
const BROKEN_PACK = path.resolve(__dirname, "../../fixtures/branding-pack-broken");

const inPack = (...steps: string[]) => toBarUrl(path.join(PACK, "missions", ...steps));

function recordingLog() {
    const lines = { info: [] as string[], warn: [] as string[] };

    return { lines, info: (message: string) => lines.info.push(message), warn: (message: string) => lines.warn.push(message) };
}

// Why a mission file cannot be used, or nothing when it can.
const refused = (file: unknown) => {
    const read = parseMissionPresentationFile(typeof file === "string" ? file : JSON.stringify(file));

    return "unusable" in read ? read.unusable : undefined;
};

// An object without one of its keys.
const without = (from: Record<string, unknown>, key: string) => Object.fromEntries(Object.entries(from).filter(([name]) => name !== key));

describe("a mission file", () => {
    it("needs nothing but its version", () => {
        expect(parseMissionPresentationFile(JSON.stringify({ version: 1 }))).toEqual({ file: { version: 1 } });
    });

    it("is taken with every part, and with any part left out", () => {
        const full = JSON.parse(fs.readFileSync(path.join(PACK, "missions/sample-campaign/mission01/mission.json"), "utf8"));
        expect(refused(full)).toBeUndefined();

        for (const part of ["notes", "place", "briefing", "debrief", "results"]) {
            expect(refused(without(full, part))).toBeUndefined();
        }
        for (const part of ["actors", "runSheet", "objectives", "intel", "arsenal"]) {
            const briefing = without(full.briefing, part);
            // The engineer is this scene's own actor: without the actors, the frame that names them goes too.
            const runSheet = part === "actors" ? full.briefing.runSheet.slice(0, 2) : briefing.runSheet;
            expect(refused({ ...full, briefing: { ...briefing, runSheet } })).toBeUndefined();
        }
        expect(refused({ version: 1, briefing: {}, debrief: {}, results: {} })).toBeUndefined();
        expect(refused({ version: 1, briefing: { intel: { caption: "A caption with no picture" } }, debrief: { battleReport: { picture: "report.png" } } })).toBeUndefined();
        expect(refused({ version: 1, $schema: "../mission.schema.json", place: { planet: "sample-planet" } })).toBeUndefined();
    });

    it("is refused when it is not JSON, not an object, or has no version", () => {
        expect(refused("{ not json")).toContain("not valid JSON");
        expect(refused("[]")).toBe("not a Mission presentation object");
        expect(refused("null")).toBe("not a Mission presentation object");
        expect(refused({})).toContain("must have required property 'version'");
        expect(refused({ version: "1" })).toContain("/version must be integer");
        expect(refused({ version: 0 })).toContain("/version must be >= 1");
    });

    it("is refused when it was written for a newer client, whatever else is in it", () => {
        expect(refused({ version: 2, somethingNew: true })).toBe("written for a newer client (version 2; this client reads version 1)");
    });

    it("is refused for a field it does not know, at any depth", () => {
        expect(refused({ version: 1, breifing: {} })).toContain('must NOT have additional properties (got "breifing")');
        expect(refused({ version: 1, briefing: { runsheet: [] } })).toContain('(got "runsheet")');
        expect(refused({ version: 1, briefing: { runSheet: [{ actor: "a", text: "A line", mood: "grim" }] } })).toContain('(got "mood")');
        expect(refused({ version: 1, briefing: { actors: [{ id: "a", name: "A", portait: "a.png" }] } })).toContain('(got "portait")');
        expect(refused({ version: 1, place: { planet: "sample-planet", body: "x" } })).toContain('(got "body")');
        expect(refused({ version: 1, results: { codex: [{ name: "Entry", type: "Unit" }] } })).toContain('(got "type")');
        // Parsed as its own key, never as the object's prototype.
        expect(refused('{ "version": 1, "__proto__": { "briefing": {} } }')).toContain('(got "__proto__")');
    });

    it("is refused for a part of the wrong type or with nothing in it", () => {
        expect(refused({ version: 1, briefing: [] })).toContain("/briefing must be object");
        expect(refused({ version: 1, briefing: { objectives: "Take the ridge" } })).toContain("/briefing/objectives must be array");
        expect(refused({ version: 1, briefing: { objectives: [""] } })).toContain("/briefing/objectives/0");
        expect(refused({ version: 1, briefing: { objectives: ["   "] } })).toContain("/briefing/objectives/0");
        expect(refused({ version: 1, briefing: { runSheet: [{ actor: "a" }] } })).toContain("must have required property 'text'");
        expect(refused({ version: 1, briefing: { runSheet: [{ text: "A line" }] } })).toContain("must have required property 'actor'");
        expect(refused({ version: 1, briefing: { actors: [{ id: "Commander One", name: "A" }] } })).toContain("/briefing/actors/0/id");
        expect(refused({ version: 1, briefing: { arsenal: [{ icon: "tank.png" }] } })).toContain("must have required property 'name'");
        expect(refused({ version: 1, briefing: { intel: {} } })).toContain("/briefing/intel");
        expect(refused({ version: 1, place: { site: "site-01" } })).toContain("must have required property 'planet'");
        expect(refused({ version: 1, place: { planet: "a planet" } })).toContain("/place/planet");
        expect(refused({ version: 1, results: { defeatTip: 7 } })).toContain("/results/defeatTip must be string");
    });

    it("is refused when it holds more than a screen could show", () => {
        const line = { actor: "a", text: "A line" };
        expect(refused({ version: 1, briefing: { runSheet: Array(PRESENTATION_LIMITS.frames + 1).fill(line) } })).toContain("/briefing/runSheet must NOT have more than 200 items");
        expect(refused({ version: 1, briefing: { objectives: Array(PRESENTATION_LIMITS.objectives + 1).fill("One more") } })).toContain("/briefing/objectives must NOT have more than 12 items");
        expect(refused({ version: 1, briefing: { runSheet: [{ actor: "a", text: "x".repeat(PRESENTATION_LIMITS.line + 1) }] } })).toContain("must NOT have more than 2000 characters");
        expect(refused({ version: 1, results: { defeatTip: "x".repeat(PRESENTATION_LIMITS.text + 1) } })).toContain("must NOT have more than 300 characters");
        expect(refused(JSON.stringify({ version: 1, notes: "x".repeat(PRESENTATION_FILE_MAX_BYTES) }))).toBe("larger than 256 KB");
    });

    it("lists a few of a file's problems and counts the rest", () => {
        const problem = refused({ version: 1, a: 1, b: 2, c: 3, d: 4, e: 5 });

        expect(problem?.split("; ")).toHaveLength(4);
        expect(problem).toContain("; and 2 more");
    });

    describe("naming a picture or a sound", () => {
        const picture = (reference: unknown) => refused({ version: 1, briefing: { intel: { picture: reference } } });
        const sound = (reference: unknown) => refused({ version: 1, briefing: { runSheet: [{ actor: "a", text: "A line", sound: reference }] } });

        it("takes a path from its own folder or from the top of the pack", () => {
            for (const reference of ["intel.png", "art/intel.JPG", "art/night shots/intel-2.webp", "intel.final.jpeg", "pack:missions/_shared/intel.svg", "pack:textures/intel.png"]) {
                expect(picture(reference)).toBeUndefined();
            }
            for (const reference of ["line-01.ogg", "voice/line_01.MP3", "pack:missions/_shared/line.wav"]) {
                expect(sound(reference)).toBeUndefined();
            }
        });

        it("refuses a path that could leave the pack", () => {
            for (const reference of [
                "../intel.png",
                "art/../../intel.png",
                "pack:../intel.png",
                "pack:missions/../../intel.png",
                "/intel.png",
                "pack:/intel.png",
                "C:/Users/someone/intel.png",
                "C:\\Users\\someone\\intel.png",
                "art\\intel.png",
                "\\\\server\\share\\intel.png",
                "./intel.png",
                ".hidden/intel.png",
                "art//intel.png",
                "file:///intel.png",
                "https://example.com/intel.png",
                "bar://intel.png",
                "pack:pack:intel.png",
                "intel.png?x=1",
                "intel%2F..%2F.png",
                "~/intel.png",
            ]) {
                expect(picture(reference), reference).toContain("/briefing/intel/picture");
            }
        });

        it("refuses a file of another kind, or no file at all", () => {
            for (const reference of ["intel.exe", "intel", "intel.png.exe", "intel.ogg", "", ".png", 7]) {
                expect(picture(reference), String(reference)).toContain("/briefing/intel/picture");
            }
            for (const reference of ["line.png", "line.flac", "line"]) {
                expect(sound(reference), reference).toContain("/briefing/runSheet/0/sound");
            }
            expect(picture("x".repeat(197) + ".png")).toContain("must NOT have more than 200 characters");
        });
    });
});

describe("a campaign file", () => {
    it("holds a cast and a place, and refuses anything else", () => {
        const good = { version: 1, notes: "A note", place: { planet: "sample-planet" }, actors: [{ id: "commander", name: "Sample Commander", portrait: "commander.png" }] };

        expect(parseCampaignPresentationFile(JSON.stringify(good))).toEqual({ file: good });
        expect(parseCampaignPresentationFile(JSON.stringify({ version: 1 }))).toEqual({ file: { version: 1 } });
        expect(parseCampaignPresentationFile(JSON.stringify({ version: 1, briefing: {} }))).toEqual({ unusable: expect.stringContaining('(got "briefing")') });
        expect(parseCampaignPresentationFile(JSON.stringify({ version: 3 }))).toEqual({ unusable: expect.stringContaining("newer client") });
        expect(parseCampaignPresentationFile("nonsense")).toEqual({ unusable: expect.stringContaining("not valid JSON") });
    });
});

describe("reading a pack's missions folder", () => {
    it("gives every mission's material with its files as bar:// URLs and its actors looked up", () => {
        const log = recordingLog();
        const read = readMissionPresentations(PACK, log);

        expect(Object.keys(read ?? {})).toEqual(["sample-campaign"]);
        const campaign = read!["sample-campaign"];
        expect(campaign.place).toEqual({ planet: "sample-planet" });
        expect(campaign.language).toEqual({ en: { cast: { commander: "Sample Commander" } }, fr: { "cast.commander": "Commandant d'exemple" } });
        expect(Object.keys(campaign.missions)).toEqual(["mission01", "mission02", "missionA"]);

        const mission = campaign.missions.mission01;
        expect(mission.place).toEqual({ planet: "sample-planet", site: "site-01" });
        expect(mission.language).toEqual({ en: { "briefing.line01": "We land at dawn.", "briefing.objective01": "Take the ridge" }, fr: { briefing: { line01: "Nous atterrissons à l'aube." } } });
        expect(mission.briefing).toEqual({
            frames: [
                // From the campaign's cast, whose portrait counts from the top of the pack. Its sound is not there.
                { actor: "commander", name: "cast.commander", portrait: inPack("_shared", "portrait-commander.svg"), text: "briefing.line01", sound: undefined, picture: undefined },
                // From the campaign's cast, whose portrait counts from the campaign's folder.
                {
                    actor: "scout",
                    name: "Sample Scout",
                    portrait: inPack("sample-campaign", "portraits", "scout.svg"),
                    text: "The ridge is clear.",
                    picture: inPack("sample-campaign", "mission01", "ridge.svg"),
                },
                // The scene's own actor, whose portrait counts from the mission's folder.
                { actor: "engineer", name: "Sample Engineer", portrait: inPack("sample-campaign", "mission01", "engineer.svg"), text: "Then we hold it." },
            ],
            objectives: ["briefing.objective01", "Hold it until relieved"],
            intel: { picture: inPack("sample-campaign", "mission01", "intel.svg"), caption: "Sample ridge, north face" },
            arsenal: [{ name: "Sample Tank", icon: inPack("_shared", "unit.svg") }, { name: "Sample Scout Car" }],
        });
        expect(mission.debrief).toEqual({
            frames: [
                { actor: "commander", name: "cast.commander", portrait: inPack("_shared", "portrait-commander.svg"), text: "The ridge is ours." },
                { actor: "scout", name: "Sample Scout", portrait: inPack("sample-campaign", "portraits", "scout.svg"), text: "No one followed us." },
            ],
            battleReport: { picture: inPack("sample-campaign", "mission01", "report.svg"), caption: "After the assault" },
        });
        expect(mission.results).toEqual({
            codex: [{ kind: "Unit", name: "Sample Tank", icon: inPack("_shared", "unit.svg") }, { name: "Sample ridge" }],
            defeatTip: "Build radar before you advance.",
        });
    });

    it("leaves out the parts a mission does not have", () => {
        const { missions } = readMissionPresentations(PACK, recordingLog())!["sample-campaign"];

        expect(missions.mission02).toEqual({ language: {}, briefing: { frames: [], objectives: ["Reach the far shore"], arsenal: [] } });
        expect(missions.missionA).toEqual({ language: {}, place: { planet: "second-planet" } });
    });

    it("says how many missions it found, and which files a mission names that are not there", () => {
        const log = recordingLog();
        readMissionPresentations(PACK, log);

        expect(log.lines.info).toEqual([`Mission presentations from ${path.join(PACK, "missions")}: 3 missions in 1 campaign`]);
        expect(log.lines.warn).toEqual(["missions/sample-campaign/mission01/mission.json: left out, not found in the pack: line-01.ogg"]);
    });

    it("skips each bad file with one line, and keeps the missions that are good", () => {
        const log = recordingLog();
        const read = readMissionPresentations(BROKEN_PACK, log);

        expect(read).toEqual({
            "sample-campaign": { place: undefined, language: {}, missions: { finalMission: { language: {}, briefing: { frames: [], objectives: ["Still shown"], arsenal: [] } } } },
        });
        expect(log.lines.warn).toEqual([
            'Ignoring missions/sample-campaign/campaign.json: (root) must NOT have additional properties (got "cast")',
            // Its frame names an actor of the cast that could not be read.
            "Ignoring missions/sample-campaign/mission01/mission.json: briefing.runSheet[0] names the actor \"commander\", who is in neither this scene's actors nor the campaign's",
            "Ignoring missions/sample-campaign/mission02/mission.json: written for a newer client (version 2; this client reads version 1)",
            expect.stringMatching(/^Ignoring missions\/sample-campaign\/missionA\/mission\.json: \/briefing\/intel\/picture must match pattern/),
            'Ignoring missions/sample-campaign/missionB/mission.json: (root) must NOT have additional properties (got "breifing")',
        ]);
        expect(log.lines.info).toEqual([`Mission presentations from ${path.join(BROKEN_PACK, "missions")}: 1 mission in 1 campaign`]);
    });

    it("has nothing for a pack with no missions folder, or one with nothing usable in it", () => {
        const log = recordingLog();

        expect(readMissionPresentations(path.join(PACK, "missions"), log)).toBeUndefined();
        expect(readMissionPresentations(path.join(PACK, "nowhere"), log)).toBeUndefined();
        expect(log.lines).toEqual({ info: [], warn: [] });
    });

    describe("in a pack made for the test", () => {
        let pack: string;
        const write = (file: string, content: unknown) => {
            fs.mkdirSync(path.dirname(path.join(pack, file)), { recursive: true });
            fs.writeFileSync(path.join(pack, file), typeof content === "string" ? content : JSON.stringify(content));
        };

        beforeEach(() => {
            pack = fs.mkdtempSync(path.join(os.tmpdir(), "mission-presentation-"));
        });

        afterEach(() => {
            fs.rmSync(pack, { recursive: true, force: true });
        });

        it("gives a frame's sound as a bar:// URL when the file is there", () => {
            write("missions/sample-campaign/mission01/mission.json", {
                version: 1,
                briefing: { actors: [{ id: "commander", name: "Sample Commander" }], runSheet: [{ actor: "commander", text: "We land at dawn.", sound: "voice/line-01.ogg" }] },
            });
            // An empty stand-in: only its being there is looked at.
            write("missions/sample-campaign/mission01/voice/line-01.ogg", "");
            const log = recordingLog();
            const read = readMissionPresentations(pack, log)!;

            expect(read["sample-campaign"].missions.mission01.briefing?.frames).toEqual([
                { actor: "commander", name: "Sample Commander", text: "We land at dawn.", sound: toBarUrl(path.join(pack, "missions", "sample-campaign", "mission01", "voice", "line-01.ogg")) },
            ]);
            expect(log.lines.warn).toEqual([]);
        });

        it("drops a part whose only picture is not there, and the mission with it when nothing is left", () => {
            write("missions/sample-campaign/mission01/mission.json", { version: 1, briefing: { intel: { picture: "intel.png" } } });
            write("missions/sample-campaign/mission02/mission.json", { version: 1, briefing: { intel: { picture: "intel.png", caption: "A caption" } } });
            const log = recordingLog();
            const read = readMissionPresentations(pack, log)!;

            expect(read["sample-campaign"].missions).toEqual({ mission02: { language: {}, briefing: { frames: [], objectives: [], intel: { caption: "A caption" }, arsenal: [] } } });
            expect(log.lines.warn).toHaveLength(2);
        });

        it("reads no campaign or mission from a folder set aside with an underscore or a dot", () => {
            const file = { version: 1, briefing: { objectives: ["An objective"] } };
            write("missions/_drafts/mission01/mission.json", file);
            write("missions/.hidden/mission01/mission.json", file);
            write("missions/__proto__/mission01/mission.json", file);
            write("missions/sample-campaign/_old/mission.json", file);
            write("missions/sample-campaign/language/mission.json", file);
            write("missions/sample-campaign/mission01/mission.json", file);
            const read = readMissionPresentations(pack, recordingLog())!;

            expect(Object.keys(read)).toEqual(["sample-campaign"]);
            expect(Object.keys(read["sample-campaign"].missions)).toEqual(["mission01"]);
            expect(Object.getPrototypeOf(read)).toBe(Object.prototype);
        });

        it("refuses a scene that names an actor twice, and a mission file that is a folder", () => {
            write("missions/sample-campaign/mission01/mission.json", {
                version: 1,
                briefing: {
                    actors: [
                        { id: "commander", name: "One" },
                        { id: "commander", name: "Two" },
                    ],
                },
            });
            write("missions/sample-campaign/mission02/mission.json/readme.txt", "A folder where the file should be.");
            const log = recordingLog();

            // The campaign's folder is still known, with nothing in it to show.
            expect(readMissionPresentations(pack, log)).toEqual({ "sample-campaign": { language: {}, missions: {} } });
            expect(log.lines.warn).toEqual([
                'Ignoring missions/sample-campaign/mission01/mission.json: briefing.actors names "commander" more than once',
                expect.stringMatching(/^Ignoring missions\/sample-campaign\/mission02\/mission\.json: cannot be read \(/),
            ]);
        });

        it("skips a language file that is not one, with a line, and keeps the others", () => {
            write("missions/sample-campaign/mission01/mission.json", { version: 1, briefing: { objectives: ["objective.one"] } });
            write("missions/sample-campaign/mission01/language/en.json", { "objective.one": "Take the ridge" });
            write("missions/sample-campaign/mission01/language/fr.json", { "objective.one": 7 });
            write("missions/sample-campaign/mission01/language/de.json", "{ not json");
            write("missions/sample-campaign/mission01/language/notes.txt", "Not a language file.");
            write("missions/sample-campaign/mission01/language/__proto__.json", { polluted: "yes" });
            const log = recordingLog();
            const read = readMissionPresentations(pack, log)!;

            expect(read["sample-campaign"].missions.mission01.language).toEqual({ en: { "objective.one": "Take the ridge" } });
            expect(log.lines.warn).toEqual([
                "Ignoring missions/sample-campaign/mission01/language/de.json: not a language file: an object of texts, by key",
                "Ignoring missions/sample-campaign/mission01/language/fr.json: not a language file: an object of texts, by key",
            ]);
            expect(({} as Record<string, unknown>).polluted).toBeUndefined();
        });
    });
});
