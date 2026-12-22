// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A campaign the pack announces as not ready yet: the `upcoming` part of a campaign.json, as main reads it.

import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseCampaignPresentationFile, readMissionPresentations } from "@main/config/mission-presentation";
import { toBarUrl } from "@shared/bar-url";
import { UPCOMING_LIMITS } from "@shared/mission-presentation";

const announced = {
    kicker: "SECOND CAMPAIGN",
    title: "Sample Sequel",
    pitch: "A second sample campaign, told in a line or two.",
    status: "Locked until the sample campaign is finished",
    button: "LOCKED",
    mark: "mark.svg",
    picture: "pack:missions/_shared/sequel.png",
};

// Why a campaign file with this announcement cannot be used, or nothing when it can.
const refused = (upcoming: unknown) => {
    const read = parseCampaignPresentationFile(JSON.stringify({ version: 1, upcoming }));

    return "unusable" in read ? read.unusable : undefined;
};

function recordingLog() {
    const lines = { info: [] as string[], warn: [] as string[] };

    return { lines, info: (message: string) => lines.info.push(message), warn: (message: string) => lines.warn.push(message) };
}

describe("a campaign file's announcement of a campaign that is not ready yet", () => {
    it("is taken with every part, and with nothing but its title", () => {
        expect(parseCampaignPresentationFile(JSON.stringify({ version: 1, upcoming: announced }))).toEqual({ file: { version: 1, upcoming: announced } });
        expect(refused({ title: "Sample Sequel" })).toBeUndefined();
        for (const part of ["kicker", "pitch", "status", "button", "mark", "picture"]) {
            expect(refused(Object.fromEntries(Object.entries(announced).filter(([name]) => name !== part)))).toBeUndefined();
        }
    });

    it("is refused without a title, or with a part it does not know", () => {
        expect(refused({ pitch: "A pitch with no title" })).toContain("must have required property 'title'");
        expect(refused({ ...announced, onClick: "open" })).toContain('(got "onClick")');
        expect(refused({ ...announced, button: { label: "LOCKED", href: "https://example.invalid" } })).toContain("/upcoming/button must be string");
        expect(refused("Sample Sequel")).toContain("/upcoming must be object");
        expect(refused([announced])).toContain("/upcoming must be object");
    });

    it("is refused for a text that is blank, not a text, or longer than its place on the screen", () => {
        for (const part of ["kicker", "title", "pitch", "status", "button"] as const) {
            expect(refused({ ...announced, [part]: "" })).toContain(`/upcoming/${part}`);
            expect(refused({ ...announced, [part]: "   " })).toContain(`/upcoming/${part}`);
            expect(refused({ ...announced, [part]: 7 })).toContain(`/upcoming/${part} must be string`);
            expect(refused({ ...announced, [part]: "x".repeat(UPCOMING_LIMITS[part]) })).toBeUndefined();
            expect(refused({ ...announced, [part]: "x".repeat(UPCOMING_LIMITS[part] + 1) })).toContain(`/upcoming/${part} must NOT have more than ${UPCOMING_LIMITS[part]} characters`);
        }
    });

    it("is refused for a picture that could be outside the pack, or is not a picture", () => {
        for (const part of ["mark", "picture"]) {
            for (const reference of ["../outside.png", "/etc/passwd.png", "C:/outside.png", "https://example.invalid/art.png", "bar://art.png", ".hidden/art.png", "art.exe", "art", ""]) {
                expect(refused({ ...announced, [part]: reference }), `${part}: ${reference}`).toContain(`/upcoming/${part}`);
            }
        }
    });
});

describe("reading a pack that announces a campaign as not ready yet", () => {
    let pack: string;
    const write = (file: string, content: unknown) => {
        fs.mkdirSync(path.dirname(path.join(pack, file)), { recursive: true });
        fs.writeFileSync(path.join(pack, file), typeof content === "string" ? content : JSON.stringify(content));
    };
    const inPack = (...steps: string[]) => toBarUrl(path.join(pack, "missions", ...steps));

    beforeEach(() => {
        pack = fs.mkdtempSync(path.join(os.tmpdir(), "upcoming-campaign-"));
        write("missions/sample-campaign/mission01/mission.json", { version: 1, briefing: { objectives: ["Take the ridge"] } });
    });

    afterEach(() => {
        fs.rmSync(pack, { recursive: true, force: true });
    });

    it("gives the announcement with its texts as written and its pictures as bar:// URLs", () => {
        write("missions/second-campaign/campaign.json", { version: 1, upcoming: announced });
        write("missions/second-campaign/language/en.json", { sequel: { title: "Sample Sequel" } });
        // Empty stand-ins: only their being there is looked at.
        write("missions/second-campaign/mark.svg", "");
        write("missions/_shared/sequel.png", "");
        const log = recordingLog();
        const read = readMissionPresentations(pack, log)!;

        expect(Object.keys(read)).toEqual(["sample-campaign", "second-campaign"]);
        expect(read["second-campaign"]).toEqual({
            place: undefined,
            language: { en: { sequel: { title: "Sample Sequel" } } },
            missions: {},
            upcoming: { ...announced, mark: inPack("second-campaign", "mark.svg"), picture: inPack("_shared", "sequel.png") },
        });
        expect(read["sample-campaign"]).not.toHaveProperty("upcoming");
        expect(log.lines.warn).toEqual([]);
        expect(log.lines.info).toEqual([`Mission presentations from ${path.join(pack, "missions")}: 1 mission in 2 campaigns, 1 announced as not ready yet`]);
    });

    it("keeps the words when a picture is not in the pack, and says which", () => {
        write("missions/second-campaign/campaign.json", { version: 1, upcoming: announced });
        const log = recordingLog();
        const read = readMissionPresentations(pack, log)!;

        expect(read["second-campaign"].upcoming).toEqual({ ...announced, mark: undefined, picture: undefined });
        expect(log.lines.warn).toEqual(["missions/second-campaign/campaign.json: left out, not found in the pack: mark.svg, pack:missions/_shared/sequel.png"]);
    });

    it("keeps a campaign closed when its announcement is wrong anywhere, with one line, and keeps the other campaigns", () => {
        write("missions/second-campaign/campaign.json", { version: 1, upcoming: { ...announced, link: "https://example.invalid" } });
        write("missions/third-campaign/campaign.json", { version: 1, upcoming: { pitch: "No title" } });
        const log = recordingLog();
        const read = readMissionPresentations(pack, log)!;

        expect(Object.keys(read)).toEqual(["sample-campaign", "second-campaign", "third-campaign"]);
        for (const id of ["second-campaign", "third-campaign"]) expect(read[id]).toEqual({ language: {}, missions: {}, closed: true });
        expect(log.lines.warn).toEqual([
            'Ignoring missions/second-campaign/campaign.json: /upcoming must NOT have additional properties (got "link")',
            "Ignoring missions/third-campaign/campaign.json: /upcoming must have required property 'title'",
        ]);
        expect(log.lines.info).toEqual([`Mission presentations from ${path.join(pack, "missions")}: 1 mission in 3 campaigns`]);
    });

    it("knows every campaign it has a folder for, with something to show or not, and no file that is not a folder", () => {
        write("missions/second-campaign/campaign.json", { version: 1, upcoming: announced });
        write("missions/third-campaign/campaign.json", { version: 1, actors: [{ id: "commander", name: "Commander" }] });
        fs.mkdirSync(path.join(pack, "missions/fourth-campaign"));
        write("missions/notes.txt", "Not a campaign.");
        const read = readMissionPresentations(pack, recordingLog())!;

        expect(Object.keys(read)).toEqual(["fourth-campaign", "sample-campaign", "second-campaign", "third-campaign"]);
        for (const id of ["third-campaign", "fourth-campaign"]) expect(read[id]).toEqual({ place: undefined, language: {}, missions: {} });
    });

    it("keeps a campaign closed when its file is there but cannot be read", () => {
        // A folder in the file's place cannot be read as a file, as one held by another program cannot.
        fs.mkdirSync(path.join(pack, "missions/second-campaign/campaign.json"), { recursive: true });
        const log = recordingLog();
        const read = readMissionPresentations(pack, log)!;

        expect(read["second-campaign"]).toEqual({ language: {}, missions: {}, closed: true });
        expect(log.lines.warn).toHaveLength(1);
        expect(log.lines.warn[0]).toMatch(/^Ignoring missions\/second-campaign\/campaign\.json: cannot be read \(/);
    });
});
