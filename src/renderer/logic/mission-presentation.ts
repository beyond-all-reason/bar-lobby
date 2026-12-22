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

/** A campaign that is not ready yet, as campaign select announces it: every word and picture is the pack's. */
export interface PresentedUpcomingCampaign {
    id: string;
    kicker?: string;
    title: string;
    pitch?: string;
    status?: string;
    button?: string;
    markUrl?: string;
    pictureUrl?: string;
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

/**
 * Those of the install's campaigns that are open to the player. While the pack announces a campaign as not ready yet,
 * the pack says what is: the announced one is left out though the install may already have content for it, and so is
 * one the pack knows nothing of, such as a test campaign. Where the pack knows none of them, those not announced are
 * all open, so nothing is held back for want of an entry in the pack.
 */
function open<T extends { readonly id: string }>(installed: readonly T[]): T[] {
    const all = brandingLogic.missions() ?? {};
    // Own entries only, as above.
    const known = (campaign: T) => Object.hasOwn(all, campaign.id);
    const notReady = (campaign: (typeof all)[string]) => !!campaign.upcoming || !!campaign.closed;
    if (!Object.values(all).some(notReady)) return [...installed];
    const ready = installed.filter((campaign) => !known(campaign) || !notReady(all[campaign.id]));
    const presented = ready.filter(known);

    return presented.length ? presented : ready;
}

/**
 * The campaign the pack announces as not ready yet, in a language: the first by id. None when the pack announces
 * none. The pack alone says when a campaign is ready, by no longer announcing it; content for it changes nothing.
 */
function upcoming(locale: string): PresentedUpcomingCampaign | undefined {
    const all = brandingLogic.missions() ?? {};
    // Own entries only, as above: Object.keys gives no others.
    const id = Object.keys(all)
        .sort()
        .find((candidate) => all[candidate].upcoming);
    const announced = id === undefined ? undefined : all[id].upcoming;
    if (id === undefined || !announced) return undefined;
    const tables = [all[id].language] as LanguageTables[];
    const text = (written: string) => resolveContentText(written, locale, tables);

    return {
        id,
        kicker: announced.kicker && text(announced.kicker),
        title: text(announced.title),
        pitch: announced.pitch && text(announced.pitch),
        status: announced.status && text(announced.status),
        button: announced.button && text(announced.button),
        markUrl: announced.mark,
        pictureUrl: announced.picture,
    };
}

/** What the pack puts over a campaign's title on campaign select, in a language: a kicker, a mark, both or neither. */
export interface PresentedCampaignHead {
    kicker?: string;
    markUrl?: string;
}

function head(campaignId: string, locale: string): PresentedCampaignHead {
    const all = brandingLogic.missions();
    // Own entries only, as above.
    if (!all || !Object.hasOwn(all, campaignId)) return {};
    const campaign = all[campaignId];
    const kicker = campaign.kicker && resolveContentText(campaign.kicker, locale, [campaign.language] as LanguageTables[]);

    return { ...(kicker && { kicker }), ...(campaign.mark && { markUrl: campaign.mark }) };
}

export const missionPresentationLogic = {
    of,
    open,
    upcoming,
    head,
    /** How many missions the pack has material for, in branded mode. */
    count: () => countMissionPresentations(brandingLogic.missions()),
};
