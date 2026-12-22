// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Reads the branding pack's missions folder: the presentation material for each mission's screens. The format,
// and why it is checked so strictly, is in @shared/mission-presentation. Nothing here throws: a file that cannot
// be used costs the one mission it is for, and is said once in the log.
//
// Relative imports and no Electron, like the content loader, so a script can run this over a folder as it is.

import fs from "fs";
import path from "path";
import type { TSchema } from "@sinclair/typebox";
import Ajv2020 from "ajv/dist/2020";
import { describeError, relevantErrors } from "../content/singleplayer/files";
import { toBarUrl } from "../../shared/bar-url";
import type { LanguageTables } from "../../shared/content/content-text";
import type { LanguageTable } from "../../shared/content/schema/language-file";
import {
    CAMPAIGN_FILE,
    CampaignPresentationFile,
    LANGUAGE_DIR,
    MISSION_FILE,
    MISSIONS_DIR,
    MissionPresentationFile,
    MissionPresentations,
    parseAssetReference,
    PresentationActor,
    ResolvedCaptioned,
    ResolvedFrame,
    ResolvedMissionPresentation,
    ResolvedUpcomingCampaign,
    SUPPORTED_PRESENTATION_VERSION,
    UpcomingCampaign,
} from "../../shared/mission-presentation";

export interface PresentationLog {
    info(message: string): void;
    warn(message: string): void;
}

/** Larger than any real file: one that is bigger is not parsed at all. */
export const PRESENTATION_FILE_MAX_BYTES = 256 * 1024;

// How many of a file's problems its one log line lists.
const PROBLEMS_SHOWN = 3;

// No coercion and no defaults, as for content: a file is read exactly as written.
const ajv = new Ajv2020({ strict: true, allErrors: true, verbose: true });
const validateMission = ajv.compile(MissionPresentationFile);
const validateCampaign = ajv.compile(CampaignPresentationFile);

type Parsed<T> = { file: T } | { unusable: string };

function parse<T>(text: string, validate: ReturnType<typeof ajv.compile>, schema: TSchema): Parsed<T> {
    if (Buffer.byteLength(text, "utf8") > PRESENTATION_FILE_MAX_BYTES) return { unusable: `larger than ${PRESENTATION_FILE_MAX_BYTES / 1024} KB` };
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch (error) {
        return { unusable: `not valid JSON (${error instanceof Error ? error.message : String(error)})` };
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return { unusable: `not a ${schema.title} object` };
    // Said before the schema is tried: a newer file fails it for reasons that would only mislead.
    const version = (parsed as { version?: unknown }).version;
    if (typeof version === "number" && Number.isInteger(version) && version > SUPPORTED_PRESENTATION_VERSION) {
        return { unusable: `written for a newer client (version ${version}; this client reads version ${SUPPORTED_PRESENTATION_VERSION})` };
    }
    if (!validate(parsed)) {
        const problems = relevantErrors(validate.errors ?? []).map(describeError);
        const more = problems.length > PROBLEMS_SHOWN ? `; and ${problems.length - PROBLEMS_SHOWN} more` : "";
        return { unusable: problems.slice(0, PROBLEMS_SHOWN).join("; ") + more };
    }

    return { file: parsed as T };
}

/** The text of a mission.json as its file, or why it cannot be used. */
export function parseMissionPresentationFile(text: string): Parsed<MissionPresentationFile> {
    return parse(text, validateMission, MissionPresentationFile);
}

/** The text of a campaign.json as its file, or why it cannot be used. */
export function parseCampaignPresentationFile(text: string): Parsed<CampaignPresentationFile> {
    return parse(text, validateCampaign, CampaignPresentationFile);
}

// A folder's names; nothing when it is not a folder.
function folderNames(dir: string): string[] | undefined {
    try {
        return fs.readdirSync(dir);
    } catch {
        return undefined;
    }
}

const listNames = (dir: string): string[] => folderNames(dir) ?? [];

// A file's text; nothing when it is not there; why, when it is there and cannot be read.
function readText(file: string): string | undefined | { unreadable: string } {
    try {
        return fs.readFileSync(file, "utf8");
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR") return undefined;
        return { unreadable: code ?? (error instanceof Error ? error.message : String(error)) };
    }
}

// A campaign's or a mission's folder: never one set aside with `_`, a hidden one, or one of the format's own names.
const isItemName = (name: string) => !name.startsWith("_") && !name.startsWith(".") && name !== LANGUAGE_DIR && name !== CAMPAIGN_FILE && name !== MISSION_FILE;

const LOCALE_FILE = /^([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)\.json$/;

function isLanguageTable(value: unknown): value is LanguageTable {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return false;

    return Object.values(value).every((entry) => typeof entry === "string" || isLanguageTable(entry));
}

/** Where everything is read from and said to, and which files are known to be there. */
class Pack {
    private readonly root: string;
    private readonly listings = new Map<string, Set<string>>();

    constructor(
        packPath: string,
        private readonly log: PresentationLog
    ) {
        this.root = path.resolve(packPath);
    }

    /** A path as the log names it: from the top of the pack, with forward slashes. */
    name(file: string): string {
        return path.relative(this.root, file).split(path.sep).join("/");
    }

    warn(file: string, problem: string) {
        this.log.warn(`Ignoring ${this.name(file)}: ${problem}`);
    }

    private has(file: string): boolean {
        const dir = path.dirname(file);
        let names = this.listings.get(dir);
        if (!names) {
            names = new Set(listNames(dir));
            this.listings.set(dir, names);
        }

        return names.has(path.basename(file));
    }

    /**
     * The bar:// URL of a file a reference names, counted from `folder` unless the reference counts from the pack.
     * Nothing, and a note of it in `missing`, for one that is not in the pack. The schema has already refused a
     * reference that steps up or names a drive; the check here does not rely on that.
     */
    url(reference: string, folder: string, missing: string[]): string | undefined {
        const { fromPack, segments } = parseAssetReference(reference);
        const file = path.resolve(fromPack ? this.root : folder, ...segments);
        if (!file.startsWith(this.root + path.sep) || !this.has(file)) {
            missing.push(reference);
            return undefined;
        }

        return toBarUrl(file);
    }

    /** The language files of a folder's language/ folder, by locale. */
    language(folder: string): LanguageTables {
        const dir = path.join(folder, LANGUAGE_DIR);
        const tables: LanguageTables = {};
        for (const name of listNames(dir).sort()) {
            const locale = LOCALE_FILE.exec(name)?.[1];
            if (!locale) continue;
            const file = path.join(dir, name);
            const text = readText(file);
            if (text === undefined) continue;
            if (typeof text !== "string") {
                this.warn(file, `cannot be read (${text.unreadable})`);
                continue;
            }
            let table: unknown;
            try {
                table = text.length > PRESENTATION_FILE_MAX_BYTES ? undefined : JSON.parse(text);
            } catch {
                table = undefined;
            }
            if (isLanguageTable(table)) tables[locale] = table;
            else this.warn(file, "not a language file: an object of texts, by key");
        }

        return tables;
    }
}

// What a file's folder and its campaign give to the reading of one scene.
interface Scene {
    actors?: PresentationActor[];
    runSheet?: { actor: string; text: string; sound?: string; picture?: string }[];
}

interface Cast {
    actors: PresentationActor[];
    // The folder the cast's portraits are counted from.
    folder: string;
}

function resolveMission(pack: Pack, file: MissionPresentationFile, folder: string, cast: Cast, missing: string[]): ResolvedMissionPresentation | { unusable: string } {
    const problems: string[] = [];

    function frames(scene: Scene | undefined, where: string): ResolvedFrame[] {
        const own = scene?.actors ?? [];
        const repeated = own.map((actor) => actor.id).filter((id, index, ids) => ids.indexOf(id) !== index);
        if (repeated.length) problems.push(`${where}.actors names ${[...new Set(repeated)].map((id) => JSON.stringify(id)).join(", ")} more than once`);

        return (scene?.runSheet ?? []).flatMap((frame, index) => {
            const mine = own.find((actor) => actor.id === frame.actor);
            const actor = mine ?? cast.actors.find((candidate) => candidate.id === frame.actor);
            if (!actor) {
                problems.push(`${where}.runSheet[${index}] names the actor ${JSON.stringify(frame.actor)}, who is in neither this scene's actors nor the campaign's`);
                return [];
            }

            return [
                {
                    actor: actor.id,
                    name: actor.name,
                    portrait: actor.portrait && pack.url(actor.portrait, mine ? folder : cast.folder, missing),
                    text: frame.text,
                    sound: frame.sound && pack.url(frame.sound, folder, missing),
                    picture: frame.picture && pack.url(frame.picture, folder, missing),
                },
            ];
        });
    }

    // A picture that is not in the pack is left out, and with it a part that then has nothing.
    function captioned(part: { picture?: string; caption?: string } | undefined): ResolvedCaptioned | undefined {
        const picture = part?.picture && pack.url(part.picture, folder, missing);

        return picture || part?.caption ? { picture, caption: part?.caption } : undefined;
    }

    const briefing = {
        frames: frames(file.briefing, "briefing"),
        objectives: file.briefing?.objectives ?? [],
        intel: captioned(file.briefing?.intel),
        arsenal: (file.briefing?.arsenal ?? []).map((unit) => ({ name: unit.name, icon: unit.icon && pack.url(unit.icon, folder, missing) })),
    };
    const debrief = { frames: frames(file.debrief, "debrief"), battleReport: captioned(file.debrief?.battleReport) };
    const results = {
        codex: (file.results?.codex ?? []).map((entry) => ({ kind: entry.kind, name: entry.name, icon: entry.icon && pack.url(entry.icon, folder, missing) })),
        defeatTip: file.results?.defeatTip,
    };
    if (problems.length) return { unusable: problems.join("; ") };

    return {
        place: file.place,
        language: pack.language(folder),
        briefing: briefing.frames.length || briefing.objectives.length || briefing.intel || briefing.arsenal.length ? briefing : undefined,
        debrief: debrief.frames.length || debrief.battleReport ? debrief : undefined,
        results: results.codex.length || results.defeatTip ? results : undefined,
    };
}

// A campaign that is not ready yet, with its pictures looked up. One that is not in the pack is left out; the words stand.
function resolveUpcoming(pack: Pack, upcoming: UpcomingCampaign, folder: string, missing: string[]): ResolvedUpcomingCampaign {
    return {
        kicker: upcoming.kicker,
        title: upcoming.title,
        pitch: upcoming.pitch,
        status: upcoming.status,
        button: upcoming.button,
        mark: upcoming.mark && pack.url(upcoming.mark, folder, missing),
        picture: upcoming.picture && pack.url(upcoming.picture, folder, missing),
    };
}

const hasMaterial = (mission: ResolvedMissionPresentation) => !!(mission.place || mission.briefing || mission.debrief || mission.results);

/**
 * Everything usable in the missions folder of the pack at `packPath`, with an entry for each campaign folder, or
 * nothing when it has no campaign folders. What is wrong with the rest is said to `log`, a line a file.
 */
export function readMissionPresentations(packPath: string, log: PresentationLog): MissionPresentations | undefined {
    const pack = new Pack(packPath, log);
    const root = path.join(packPath, MISSIONS_DIR);
    const presentations: MissionPresentations = {};
    let missionCount = 0;
    let upcomingCount = 0;

    for (const campaignId of listNames(root).filter(isItemName).sort()) {
        const campaignFolder = path.join(root, campaignId);
        const names = folderNames(campaignFolder);
        if (!names) continue;
        const cast: Cast = { actors: [], folder: campaignFolder };
        let place: ResolvedMissionPresentation["place"];
        let upcoming: ResolvedUpcomingCampaign | undefined;
        let closed = false;
        let head: { kicker?: string; mark?: string } = {};

        if (names.includes(CAMPAIGN_FILE)) {
            const file = path.join(campaignFolder, CAMPAIGN_FILE);
            const text = readText(file);
            const read = typeof text === "string" ? parseCampaignPresentationFile(text) : { unusable: `cannot be read (${text?.unreadable ?? "not a file"})` };
            if ("unusable" in read) {
                pack.warn(file, read.unusable);
                // Looked for in the text, as it may not be JSON: a slip in an announcement must not open the campaign.
                // Nor may a file that cannot be read, as it cannot be looked in.
                closed = typeof text === "string" ? text.includes('"upcoming"') : text !== undefined;
            } else {
                cast.actors = read.file.actors ?? [];
                place = read.file.place;
                // A picture that is not in the pack is left out; the words stand.
                const missing: string[] = [];
                const mark = read.file.mark && pack.url(read.file.mark, campaignFolder, missing);
                head = { ...(read.file.kicker && { kicker: read.file.kicker }), ...(mark && { mark }) };
                if (read.file.upcoming) upcoming = resolveUpcoming(pack, read.file.upcoming, campaignFolder, missing);
                if (missing.length) log.warn(`${pack.name(file)}: left out, not found in the pack: ${[...new Set(missing)].join(", ")}`);
            }
        }

        const missions: Record<string, ResolvedMissionPresentation> = {};
        for (const missionId of names.filter(isItemName).sort()) {
            const folder = path.join(campaignFolder, missionId);
            const file = path.join(folder, MISSION_FILE);
            const text = readText(file);
            // A folder without the file is not a mission's: nothing to say.
            if (text === undefined) continue;
            const read = typeof text === "string" ? parseMissionPresentationFile(text) : { unusable: `cannot be read (${text.unreadable})` };
            const missing: string[] = [];
            const mission = "unusable" in read ? read : resolveMission(pack, read.file, folder, cast, missing);
            if ("unusable" in mission) {
                pack.warn(file, mission.unusable);
                continue;
            }
            if (missing.length) log.warn(`${pack.name(file)}: left out, not found in the pack: ${[...new Set(missing)].join(", ")}`);
            if (hasMaterial(mission)) missions[missionId] = mission;
        }

        // Every folder has its entry, with something to show or not: the pack knows the campaigns it has folders for.
        presentations[campaignId] = { place, language: pack.language(campaignFolder), ...head, missions, ...(upcoming && { upcoming }), ...(closed && { closed }) };
        missionCount += Object.keys(missions).length;
        if (upcoming) upcomingCount++;
    }

    const campaignCount = Object.keys(presentations).length;
    if (!campaignCount) return undefined;
    const announced = upcomingCount ? `, ${upcomingCount} announced as not ready yet` : "";
    log.info(`Mission presentations from ${root}: ${missionCount} ${missionCount === 1 ? "mission" : "missions"} in ${campaignCount} ${campaignCount === 1 ? "campaign" : "campaigns"}${announced}`);

    return presentations;
}
