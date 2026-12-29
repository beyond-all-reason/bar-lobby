// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The kicker and mark a campaign.json may put over its campaign's title on campaign select, as main reads them.

import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseCampaignPresentationFile, readMissionPresentations } from "@main/config/mission-presentation";
import { toBarUrl } from "@shared/bar-url";
import { CAMPAIGN_LIMITS } from "@shared/mission-presentation";

// Why a campaign file with these parts cannot be used, or nothing when it can.
const refused = (parts: Record<string, unknown>) => {
    const read = parseCampaignPresentationFile(JSON.stringify({ version: 1, ...parts }));

    return "unusable" in read ? read.unusable : undefined;
};

function recordingLog() {
    const lines = { info: [] as string[], warn: [] as string[] };

    return { lines, info: (message: string) => lines.info.push(message), warn: (message: string) => lines.warn.push(message) };
}

describe("a campaign file's kicker and mark", () => {
    it("are taken together, apart, and beside the rest of the file", () => {
        const file = { version: 1, place: { planet: "sample-planet" }, kicker: "SAMPLE CAMPAIGN", mark: "pack:missions/_shared/sample-mark.svg" };
        expect(parseCampaignPresentationFile(JSON.stringify(file))).toEqual({ file });
        expect(refused({ kicker: "SAMPLE CAMPAIGN" })).toBeUndefined();
        expect(refused({ mark: "mark.png" })).toBeUndefined();
        expect(refused({ kicker: "x".repeat(CAMPAIGN_LIMITS.kicker) })).toBeUndefined();
    });

    it("are refused for a kicker that is blank, not a text, or too long", () => {
        expect(refused({ kicker: "" })).toContain("/kicker");
        expect(refused({ kicker: "   " })).toContain("/kicker");
        expect(refused({ kicker: 7 })).toContain("/kicker must be string");
        expect(refused({ kicker: { text: "SAMPLE" } })).toContain("/kicker must be string");
        expect(refused({ kicker: "x".repeat(CAMPAIGN_LIMITS.kicker + 1) })).toContain(`/kicker must NOT have more than ${CAMPAIGN_LIMITS.kicker} characters`);
    });

    it("are refused for a mark that could be outside the pack, or is not a picture", () => {
        for (const reference of ["../outside.png", "/etc/passwd.png", "C:/outside.png", "https://example.invalid/mark.svg", "bar://mark.svg", ".hidden/mark.svg", "mark.exe", "mark", "", 7]) {
            expect(refused({ mark: reference }), String(reference)).toContain("/mark");
        }
    });
});

describe("reading a pack whose campaign file gives a kicker and a mark", () => {
    let pack: string;
    const write = (file: string, content: unknown) => {
        fs.mkdirSync(path.dirname(path.join(pack, file)), { recursive: true });
        fs.writeFileSync(path.join(pack, file), typeof content === "string" ? content : JSON.stringify(content));
    };
    const inPack = (...steps: string[]) => toBarUrl(path.join(pack, "missions", ...steps));

    beforeEach(() => {
        pack = fs.mkdtempSync(path.join(os.tmpdir(), "campaign-head-"));
        write("missions/sample-campaign/mission01/mission.json", { version: 1, briefing: { objectives: ["Take the ridge"] } });
    });

    afterEach(() => {
        fs.rmSync(pack, { recursive: true, force: true });
    });

    it("gives the kicker as written and the mark as a bar:// URL, counted from the file's folder or the pack's top", () => {
        write("missions/sample-campaign/campaign.json", { version: 1, kicker: "sample.kicker", mark: "pack:missions/_shared/sample-mark.svg" });
        write("missions/other-campaign/campaign.json", { version: 1, mark: "mark.png" });
        // Empty stand-ins: only their being there is looked at.
        write("missions/_shared/sample-mark.svg", "");
        write("missions/other-campaign/mark.png", "");
        const log = recordingLog();
        const read = readMissionPresentations(pack, log)!;

        expect(read["sample-campaign"]).toMatchObject({ kicker: "sample.kicker", mark: inPack("_shared", "sample-mark.svg") });
        expect(read["sample-campaign"].missions).toHaveProperty("mission01");
        // A campaign with nothing but a mark is still the pack's.
        expect(read["other-campaign"]).toEqual({ place: undefined, language: {}, mark: inPack("other-campaign", "mark.png"), missions: {} });
        expect(log.lines.warn).toEqual([]);
    });

    it("keeps the kicker when the mark is not in the pack, and says which", () => {
        write("missions/sample-campaign/campaign.json", { version: 1, kicker: "SAMPLE CAMPAIGN", mark: "mark.svg" });
        const log = recordingLog();
        const read = readMissionPresentations(pack, log)!;

        expect(read["sample-campaign"].kicker).toBe("SAMPLE CAMPAIGN");
        expect(read["sample-campaign"]).not.toHaveProperty("mark");
        expect(log.lines.warn).toEqual(["missions/sample-campaign/campaign.json: left out, not found in the pack: mark.svg"]);
    });

    it("has neither when the file gives neither, and a wrong one costs the whole file", () => {
        write("missions/sample-campaign/campaign.json", { version: 1, place: { planet: "sample-planet" } });
        write("missions/other-campaign/campaign.json", { version: 1, kicker: "OTHER", mark: "../outside.svg" });
        const log = recordingLog();
        const read = readMissionPresentations(pack, log)!;

        expect(read["sample-campaign"]).not.toHaveProperty("kicker");
        expect(read["sample-campaign"]).not.toHaveProperty("mark");
        expect(read["other-campaign"]).toEqual({ language: {}, missions: {} });
        expect(log.lines.warn).toHaveLength(1);
        expect(log.lines.warn[0]).toContain("Ignoring missions/other-campaign/campaign.json: /mark");
    });
});
