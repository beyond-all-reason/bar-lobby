// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { ref } from "vue";
import { missionContentOf, optionalContentText } from "@renderer/components/campaign/mission-content";
import { clockOf } from "@renderer/components/campaign/mission-result";
import { useSpokenLines, type SpokenLine } from "@renderer/components/campaign/spoken-lines";
import type { LanguageTables } from "@shared/content/content-text";
import { MEDIA_URL, sampleCampaign } from "./sample-campaign";

const campaign = sampleCampaign();

// A mission as the campaign flow hands it to the screens: its own language tables first, then its campaign's.
function entry(id: string, language?: LanguageTables) {
    const mission = campaign.missions.find((m) => m.id === id)!;
    return {
        titleKey: mission.manifest.titleKey,
        descriptionKey: mission.manifest.descriptionKey,
        language: [language ?? mission.language, campaign.language],
        imageUrl: mission.imageUrl,
    };
}

describe("what a mission's content gives the screens", () => {
    it("gives the title, the description and the picture of a mission that has them all", () => {
        expect(missionContentOf(entry("mission01"), "en")).toEqual({
            title: "Sample mission01",
            description: "Start mission. Win: unlocks mission02, removes tutorial. Lose: nothing unlocks.",
            pictureUrl: `${MEDIA_URL}/mission01_image.png`,
        });
    });

    it("gives no picture for a mission without an image", () => {
        const content = missionContentOf(entry("mission02"), "en");
        expect(content.title).toBe("Sample mission02");
        expect(content.description).toBe("Win: unlocks missionA and missionB. Lose: brings tutorial back.");
        expect(content.pictureUrl).toBeUndefined();
    });

    it("gives no description when its text is empty", () => {
        const empty = { en: { "missions.mission02.title": "Sample mission02", "missions.mission02.description": "" } };
        expect(missionContentOf(entry("mission02", empty), "en")).toEqual({ title: "Sample mission02", description: undefined, pictureUrl: undefined });

        const blank = { en: { "missions.mission02.title": "Sample mission02", "missions.mission02.description": "  \n " } };
        expect(missionContentOf(entry("mission02", blank), "en").description).toBeUndefined();
    });

    it("gives no description when no language table has its key, never the key itself", () => {
        const titleOnly = { en: { "missions.mission02.title": "Sample mission02" } };
        expect(missionContentOf(entry("mission02", titleOnly), "en").description).toBeUndefined();
    });

    it("finds a mission's text in its campaign's shared tables when the mission has none of its own", () => {
        expect(missionContentOf(entry("tutorial"), "en")).toEqual({
            title: "Campaign-wide tutorial title",
            description: "Start mission, always replayable. Removed by winning mission01; losing mission02 brings it back.",
            pictureUrl: undefined,
        });
    });
});

describe("a mission's text in the lobby's language", () => {
    it("is the translation where the content has one, and English for the rest", () => {
        const content = missionContentOf(entry("mission01"), "fr");
        expect(content.title).toBe("Mission d'exemple 01");
        expect(content.description).toBe("Start mission. Win: unlocks mission02, removes tutorial. Lose: nothing unlocks.");
    });

    it("takes a regional locale's base language", () => {
        expect(missionContentOf(entry("mission01"), "fr-CA").title).toBe("Mission d'exemple 01");
    });

    it("is English in a language the content was not translated to", () => {
        expect(missionContentOf(entry("mission01"), "de").title).toBe("Sample mission01");
        expect(missionContentOf(entry("mission02"), "fr").title).toBe("Sample mission02");
    });

    it("looks optional text up as every other content text is, and gives none for a key nothing has", () => {
        const tables = [{ en: { "a.text": "Some text", "a.english": "English only" }, fr: { "a.text": "Du texte", "a.empty": "" } }];
        expect(optionalContentText("a.text", "fr", tables)).toBe("Du texte");
        expect(optionalContentText("a.english", "fr", tables)).toBe("English only");
        expect(optionalContentText("a.empty", "fr", tables)).toBeUndefined();
        expect(optionalContentText("a.missing", "fr", tables)).toBeUndefined();
    });
});

describe("a mission's time as a clock reads it", () => {
    it("is minutes and seconds, and hours from an hour on", () => {
        expect(clockOf(0)).toBe("00:00");
        expect(clockOf(492_900)).toBe("08:12");
        expect(clockOf(3_599_999)).toBe("59:59");
        expect(clockOf(4_092_000)).toBe("1:08:12");
    });

    it("is nothing for a time that is not one", () => {
        expect(clockOf(-1)).toBeUndefined();
        expect(clockOf(Number.NaN)).toBeUndefined();
        expect(clockOf(Number.POSITIVE_INFINITY)).toBeUndefined();
    });
});

describe("a conversation stepped through", () => {
    const lines: SpokenLine[] = [
        { name: "Sample commander", line: "First sample line." },
        { name: "Sample scout", line: "Second sample line." },
        { name: "Sample commander", line: "Third sample line." },
    ];

    const heard = (conversation: ReturnType<typeof useSpokenLines>) => conversation.heard.value.map((spoken) => spoken.line);

    it("says nothing when there are no lines", () => {
        expect(useSpokenLines(undefined).said.value).toBeUndefined();
        expect(useSpokenLines([]).said.value).toBeUndefined();
        expect(useSpokenLines([{ name: "Sample commander", line: "  " }]).said.value).toBeUndefined();
        expect(useSpokenLines(undefined).next()).toBe(false);
    });

    it("says each line in turn, with who is speaking among those who speak", () => {
        const conversation = useSpokenLines(lines);
        expect(conversation.said.value).toEqual({ name: "Sample commander", line: "First sample line.", participants: 2, speaking: 1 });

        expect(conversation.next()).toBe(true);
        expect(conversation.said.value).toEqual({ name: "Sample scout", line: "Second sample line.", participants: 2, speaking: 2 });

        expect(conversation.next()).toBe(true);
        expect(conversation.said.value?.line).toBe("Third sample line.");
    });

    it("is over past its last line, and says so: nothing is said and it does not start again by itself", () => {
        const conversation = useSpokenLines(lines);
        expect(conversation.over.value).toBe(false);
        conversation.next();
        conversation.next();

        expect(conversation.next()).toBe(false);
        expect(conversation.over.value).toBe(true);
        expect(conversation.said.value).toBeUndefined();
        expect(conversation.spoken.value).toBeUndefined();

        // Asked again, it stays over.
        expect(conversation.next()).toBe(false);
        expect(conversation.said.value).toBeUndefined();
    });

    it("moves on by itself once a line has been heard, and stays on its last line", () => {
        const conversation = useSpokenLines(lines);
        conversation.heardOut();
        expect(conversation.said.value?.line).toBe("Second sample line.");

        conversation.heardOut();
        conversation.heardOut();
        expect(conversation.said.value?.line).toBe("Third sample line.");
        expect(conversation.over.value).toBe(false);
    });

    it("is over when skipped, whichever line was being said", () => {
        const conversation = useSpokenLines(lines);
        conversation.next();

        conversation.end();

        expect(conversation.over.value).toBe(true);
        expect(conversation.said.value).toBeUndefined();
        expect(conversation.next()).toBe(false);
    });

    it("is said from its first line again once started over", () => {
        const conversation = useSpokenLines(lines);
        conversation.next();
        conversation.end();

        conversation.restart();

        expect(conversation.over.value).toBe(false);
        expect(conversation.said.value?.line).toBe("First sample line.");
        expect(heard(conversation)).toEqual(["First sample line."]);
    });

    it("keeps the lines shown so far, in order, for the log, and every line once it is over", () => {
        const every = ["First sample line.", "Second sample line.", "Third sample line."];
        const conversation = useSpokenLines(lines);
        expect(heard(conversation)).toEqual(["First sample line."]);

        conversation.next();
        expect(heard(conversation)).toEqual(["First sample line.", "Second sample line."]);

        // Skipped here, the third line was never shown. Over, the log has it too: it is the one place left to read it.
        conversation.end();
        expect(heard(conversation)).toEqual(every);

        // Started again, the log is back to what has been shown.
        conversation.restart();
        expect(heard(conversation)).toEqual(["First sample line."]);
        conversation.next();
        conversation.next();
        expect(heard(conversation)).toEqual(every);

        // Said to its end, it still has them all.
        conversation.next();
        expect(conversation.over.value).toBe(true);
        expect(heard(conversation)).toEqual(every);
        expect(conversation.heard.value.map((spoken) => spoken.name)).toEqual(["Sample commander", "Sample scout", "Sample commander"]);
    });

    it("has nothing for the log with no lines, and leaves out of it a line with nothing in it", () => {
        expect(useSpokenLines(undefined).heard.value).toEqual([]);

        const conversation = useSpokenLines([lines[0], { name: "Sample scout", line: "   " }, lines[2]]);
        conversation.next();
        expect(heard(conversation)).toEqual(["First sample line.", "Third sample line."]);
        expect(conversation.next()).toBe(false);
    });

    it("keeps to the lines when they change under it", () => {
        const given = ref<SpokenLine[] | undefined>(lines);
        const conversation = useSpokenLines(given);
        conversation.next();
        conversation.next();

        given.value = lines.slice(0, 1);
        expect(conversation.said.value?.line).toBe("First sample line.");
        expect(conversation.next()).toBe(false);

        given.value = undefined;
        expect(conversation.said.value).toBeUndefined();
    });
});
