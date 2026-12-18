// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A mission's presentation material as a screen shows it: the pack's material for one mission (see
// @shared/mission-presentation), with every text in the player's language. Main has already checked the files and
// made each picture and sound a bar:// URL. Only in branded mode, like everything else the pack gives; a mission
// the pack has nothing for has no presentation, and its screens draw as they do without a pack.

import type { DeepReadonly } from "vue";
import { brandingLogic } from "@renderer/logic/branding";
import { resolveContentText, type LanguageTables } from "@shared/content/content-text";
import { countMissionPresentations, type ResolvedCaptioned, type ResolvedFrame, type ResolvedMissionPresentation } from "@shared/mission-presentation";

/** A frame of a run sheet as it is said: the input the briefing and the debrief take as a spoken line. */
export interface PresentedLine {
    name: string;
    line: string;
    // The speaking actor's id: two actors may share a name.
    speaker?: string;
    portraitUrl?: string;
    soundUrl?: string;
    // Shown while the line is said.
    pictureUrl?: string;
}

export interface PresentedPicture {
    pictureUrl?: string;
    caption?: string;
}

export interface PresentedMission {
    briefing?: { lines: PresentedLine[]; objectives: string[]; intel?: PresentedPicture; arsenal: { name: string; iconUrl?: string }[] };
    debrief?: { lines: PresentedLine[]; battleReport?: PresentedPicture };
    results?: { codex: { kind?: string; name: string; iconUrl?: string }[]; defeatTip?: string };
}

/**
 * One mission's material in one language. Each text is looked up as a key in the mission's own language files and
 * then in its campaign's, in the language asked for, then its base language, then English; a text no file has is
 * the words themselves and is shown as written.
 */
export function presentMission(mission: DeepReadonly<ResolvedMissionPresentation>, campaignLanguage: DeepReadonly<LanguageTables>, locale: string): PresentedMission {
    const tables = [mission.language, campaignLanguage] as LanguageTables[];
    const text = (written: string) => resolveContentText(written, locale, tables);
    const line = (frame: DeepReadonly<ResolvedFrame>): PresentedLine => ({
        name: text(frame.name),
        line: text(frame.text),
        speaker: frame.actor,
        portraitUrl: frame.portrait,
        soundUrl: frame.sound,
        pictureUrl: frame.picture,
    });
    const picture = (part: DeepReadonly<ResolvedCaptioned> | undefined): PresentedPicture | undefined => part && { pictureUrl: part.picture, caption: part.caption && text(part.caption) };

    return {
        briefing: mission.briefing && {
            lines: mission.briefing.frames.map(line),
            objectives: mission.briefing.objectives.map(text),
            intel: picture(mission.briefing.intel),
            arsenal: mission.briefing.arsenal.map((unit) => ({ name: text(unit.name), iconUrl: unit.icon })),
        },
        debrief: mission.debrief && { lines: mission.debrief.frames.map(line), battleReport: picture(mission.debrief.battleReport) },
        results: mission.results && {
            codex: mission.results.codex.map((entry) => ({ kind: entry.kind && text(entry.kind), name: text(entry.name), iconUrl: entry.icon })),
            defeatTip: mission.results.defeatTip && text(mission.results.defeatTip),
        },
    };
}

/** The presentation of one mission of one campaign, in a language. None when the pack has nothing for it. */
function of(campaignId: string | undefined, missionId: string | undefined, locale: string): PresentedMission | undefined {
    const all = brandingLogic.missions();
    // Own entries only: an id is whatever the content calls it, and may be the name of something every object has.
    if (!all || campaignId === undefined || missionId === undefined || !Object.hasOwn(all, campaignId)) return undefined;
    const campaign = all[campaignId];
    if (!Object.hasOwn(campaign.missions, missionId)) return undefined;

    return presentMission(campaign.missions[missionId], campaign.language, locale);
}

export const missionPresentationLogic = {
    of,
    /** How many missions the pack has material for, in branded mode. */
    count: () => countMissionPresentations(brandingLogic.missions()),
};
