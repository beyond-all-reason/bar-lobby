// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

/**
 * Presentation material for a mission's screens: who speaks in its briefing and debrief and what they say, its
 * objectives, its pictures and sound bites, and what its results add. The mission's content carries none of this, so
 * an install's branding pack can, in a `missions` folder with one folder per campaign and one per mission:
 *
 *   missions/<campaign id>/campaign.json               optional: the campaign's cast, its default planet and the
 *                                                      kicker and mark over its title on campaign select, or how a
 *                                                      campaign that is not ready yet is announced
 *   missions/<campaign id>/language/<locale>.json      optional: text shared by the campaign's missions
 *   missions/<campaign id>/<mission id>/mission.json   the mission's material
 *   missions/<campaign id>/<mission id>/language/<locale>.json
 *
 * A picture or a sound is named by a path counted from the folder of the file that names it, or, with `pack:` in
 * front, from the top of the pack, so several missions can share one file. A folder whose name starts with `_` is
 * never a campaign or a mission, which makes it a place for such shared files.
 *
 * Every text is either the words themselves or a key of the language files beside it, which have the content's own
 * language file format: a text no language file has is shown as written.
 *
 * The files come from disk, so they are checked strictly before anything is used: a field the schema does not name
 * is a mistake, not a newer field. Main reads and checks them (see @main/config/mission-presentation) and hands the
 * renderer what is below under "what main hands the renderer", with every file already a bar:// URL.
 */

import { Type, type Static } from "@sinclair/typebox";
import type { LanguageTables } from "./content/content-text";

export const MISSIONS_DIR = "missions";
export const MISSION_FILE = "mission.json";
export const CAMPAIGN_FILE = "campaign.json";
export const LANGUAGE_DIR = "language";

/** In front of a reference counted from the top of the pack. */
export const PACK_REFERENCE = "pack:";

/** The newest version of these files this client reads. A file that declares a higher one is left alone. */
export const SUPPORTED_PRESENTATION_VERSION = 1;

export const PICTURE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".svg"] as const;
export const SOUND_EXTENSIONS = [".ogg", ".mp3", ".wav"] as const;

export const PRESENTATION_LIMITS = { frames: 200, actors: 32, objectives: 12, arsenal: 12, codex: 12, line: 2000, text: 300 } as const;

// One step of a path: it starts with a letter, a digit, `_` or `-`, so it is never `.`, `..` or a hidden file, and
// holds no separator, no drive and no scheme.
const SEGMENT = "[A-Za-z0-9_-][A-Za-z0-9_ .-]*";

// An extension in either case, as a pattern: JSON Schema patterns have no flag for it.
const eitherCase = (extension: string) => [...extension.slice(1)].map((character) => (/[a-z]/.test(character) ? `[${character}${character.toUpperCase()}]` : character)).join("");

const referencePattern = (extensions: readonly string[]) => `^(?:${PACK_REFERENCE})?(?:${SEGMENT}/)*${SEGMENT}\\.(?:${extensions.map(eitherCase).join("|")})$`;

const REFERENCE_RULE = `A path from this file's folder, or from the top of the pack after "${PACK_REFERENCE}". Letters, digits, spaces, _ - . and / only, and no step may start with a dot.`;

const reference = (title: string, extensions: readonly string[]) =>
    Type.String({ maxLength: 200, pattern: referencePattern(extensions), title, description: `${REFERENCE_RULE} One of ${extensions.join(" ")}.` });

const Picture = reference("Picture", PICTURE_EXTENSIONS);
const Sound = reference("Sound bite", SOUND_EXTENSIONS);

// The words themselves, or a key of the language files. Never blank.
const text = (title: string, maxLength: number = PRESENTATION_LIMITS.text) =>
    Type.String({ minLength: 1, maxLength, pattern: "\\S", title, description: "The text itself, or a key of the language files beside this file. Not blank." });

const Version = Type.Integer({ minimum: 1, title: "Version", description: `Version of this file's format. This client reads version ${SUPPORTED_PRESENTATION_VERSION}.` });
const SchemaReference = Type.String({ title: "Schema", description: "Path or URL of the JSON Schema for this file, for an editor. The client ignores it." });
const Notes = Type.String({ maxLength: 4000, title: "Notes", description: "Free text for whoever edits the file. The client ignores it." });

const worldId = (title: string) => Type.String({ maxLength: 64, pattern: "^[A-Za-z0-9][A-Za-z0-9_-]*$", title, description: `${title} id, as the planet scene's world names it.` });

export const PresentationPlace = Type.Object(
    { planet: worldId("Planet"), site: Type.Optional(worldId("Site")) },
    { additionalProperties: false, title: "Place", description: "Where the mission takes place in the planet scene." }
);

export const PresentationActor = Type.Object(
    {
        id: Type.String({ maxLength: 40, pattern: "^[a-z0-9][a-z0-9_-]*$", title: "Actor id", description: "What the run sheet's frames call this actor. Lowercase letters, digits, _ and -." }),
        name: text("Name shown for the actor"),
        portrait: Type.Optional(Picture),
    },
    { additionalProperties: false, title: "Actor", description: "Someone in a scene." }
);

export const PresentationFrame = Type.Object(
    {
        actor: Type.String({ minLength: 1, maxLength: 40, title: "Speaking actor", description: "Id of an actor of this scene, or of the campaign's cast." }),
        text: text("Dialogue", PRESENTATION_LIMITS.line),
        sound: Type.Optional(Sound),
        picture: Type.Optional(Picture),
    },
    { additionalProperties: false, title: "Frame", description: "One step of a run sheet: who speaks, what they say, the sound bite that goes with it, and a picture shown meanwhile." }
);

const Actors = Type.Array(PresentationActor, { maxItems: PRESENTATION_LIMITS.actors, title: "Actors", description: "Who is in the scene." });
const RunSheet = Type.Array(PresentationFrame, { maxItems: PRESENTATION_LIMITS.frames, title: "Run sheet", description: "The scene's frames, in order." });

const captioned = (title: string) =>
    Type.Object({ picture: Type.Optional(Picture), caption: Type.Optional(text("Caption")) }, { additionalProperties: false, minProperties: 1, title, description: "A picture, a caption, or both." });

export const UPCOMING_LIMITS = { kicker: 60, title: 60, pitch: 240, status: 120, button: 32 } as const;

// What a campaign the install has to play may add to its block on campaign select.
export const CAMPAIGN_LIMITS = { kicker: UPCOMING_LIMITS.kicker } as const;

// A campaign the install cannot play yet, as campaign select announces it on its right-hand half. All of it is the
// pack's own words and pictures: the lobby has none for a campaign it does not have.
export const UpcomingCampaign = Type.Object(
    {
        kicker: Type.Optional(text("Kicker, the small line above the title", UPCOMING_LIMITS.kicker)),
        title: text("Title", UPCOMING_LIMITS.title),
        pitch: Type.Optional(text("Pitch, a line or two about the campaign", UPCOMING_LIMITS.pitch)),
        status: Type.Optional(text("Status line, such as when the campaign opens", UPCOMING_LIMITS.status)),
        button: Type.Optional(text("Label of the button that cannot be pressed", UPCOMING_LIMITS.button)),
        mark: Type.Optional(reference("Mark, a small picture beside the kicker", PICTURE_EXTENSIONS)),
        picture: Type.Optional(reference("Picture for the right-hand half of the screen, shown dimmed behind the announcement", PICTURE_EXTENSIONS)),
    },
    {
        additionalProperties: false,
        title: "Campaign not ready yet",
        description:
            "Announces this folder's campaign on campaign select as one that cannot be played yet. While it is here the campaign stays locked, even if the install has content for it, and campaigns this pack has no folder for are not listed.",
    }
);

// mission.json in a mission's folder.
export const MissionPresentationFile = Type.Object(
    {
        $schema: Type.Optional(SchemaReference),
        version: Version,
        notes: Type.Optional(Notes),
        place: Type.Optional(PresentationPlace),
        briefing: Type.Optional(
            Type.Object(
                {
                    actors: Type.Optional(Actors),
                    runSheet: Type.Optional(RunSheet),
                    objectives: Type.Optional(Type.Array(text("Objective"), { maxItems: PRESENTATION_LIMITS.objectives, title: "Objectives" })),
                    intel: Type.Optional(captioned("Intel")),
                    arsenal: Type.Optional(
                        Type.Array(Type.Object({ name: text("Unit name"), icon: Type.Optional(Picture) }, { additionalProperties: false, title: "Unit introduced" }), {
                            maxItems: PRESENTATION_LIMITS.arsenal,
                            title: "New arsenal",
                        })
                    ),
                },
                { additionalProperties: false, title: "Briefing" }
            )
        ),
        debrief: Type.Optional(
            Type.Object(
                { actors: Type.Optional(Actors), runSheet: Type.Optional(RunSheet), battleReport: Type.Optional(captioned("Battle report")) },
                { additionalProperties: false, title: "Debrief" }
            )
        ),
        results: Type.Optional(
            Type.Object(
                {
                    codex: Type.Optional(
                        Type.Array(
                            Type.Object({ kind: Type.Optional(text("Kind of entry")), name: text("Entry name"), icon: Type.Optional(Picture) }, { additionalProperties: false, title: "Codex entry" }),
                            { maxItems: PRESENTATION_LIMITS.codex, title: "Codex" }
                        )
                    ),
                    defeatTip: Type.Optional(text("Defeat tip")),
                },
                { additionalProperties: false, title: "Results" }
            )
        ),
    },
    { additionalProperties: false, title: "Mission presentation", description: "mission.json in a mission's folder of the pack's missions folder." }
);

export type MissionPresentationFile = Static<typeof MissionPresentationFile>;

// campaign.json in a campaign's folder.
export const CampaignPresentationFile = Type.Object(
    {
        $schema: Type.Optional(SchemaReference),
        version: Version,
        notes: Type.Optional(Notes),
        place: Type.Optional(PresentationPlace),
        actors: Type.Optional(Actors),
        kicker: Type.Optional(text("Kicker, the small line above the campaign's title on campaign select", CAMPAIGN_LIMITS.kicker)),
        mark: Type.Optional(reference("Mark, a small picture beside the kicker on campaign select", PICTURE_EXTENSIONS)),
        upcoming: Type.Optional(UpcomingCampaign),
    },
    {
        additionalProperties: false,
        title: "Campaign presentation",
        description:
            "campaign.json in a campaign's folder of the pack's missions folder: the cast its missions share, where a mission that names no place is, and the kicker and mark over its title on campaign select. Or, for a campaign that is not ready yet, how it is announced.",
    }
);

export type CampaignPresentationFile = Static<typeof CampaignPresentationFile>;
export type PresentationPlace = Static<typeof PresentationPlace>;
export type PresentationActor = Static<typeof PresentationActor>;
export type UpcomingCampaign = Static<typeof UpcomingCampaign>;

/** A reference as its parts: where it counts from, and each step of the path. Only for a reference the schema passed. */
export function parseAssetReference(reference: string): { fromPack: boolean; segments: string[] } {
    const fromPack = reference.startsWith(PACK_REFERENCE);

    return { fromPack, segments: (fromPack ? reference.slice(PACK_REFERENCE.length) : reference).split("/") };
}

// ---- what main hands the renderer ----

/** A frame with its actor looked up. Texts are still to be put in the player's language; files are bar:// URLs. */
export interface ResolvedFrame {
    actor: string;
    name: string;
    portrait?: string;
    text: string;
    sound?: string;
    picture?: string;
}

export interface ResolvedCaptioned {
    picture?: string;
    caption?: string;
}

/** One mission's material. A part with nothing in it is not there. */
export interface ResolvedMissionPresentation {
    place?: PresentationPlace;
    // The mission folder's own language files.
    language: LanguageTables;
    briefing?: { frames: ResolvedFrame[]; objectives: string[]; intel?: ResolvedCaptioned; arsenal: { name: string; icon?: string }[] };
    debrief?: { frames: ResolvedFrame[]; battleReport?: ResolvedCaptioned };
    results?: { codex: { kind?: string; name: string; icon?: string }[]; defeatTip?: string };
}

/** A campaign that is not ready yet, as it is announced. Texts are still to be put in the player's language. */
export interface ResolvedUpcomingCampaign {
    kicker?: string;
    title: string;
    pitch?: string;
    status?: string;
    button?: string;
    mark?: string;
    picture?: string;
}

export interface ResolvedCampaignPresentation {
    place?: PresentationPlace;
    language: LanguageTables;
    // Over the campaign's title on campaign select. The kicker is still to be put in the player's language.
    kicker?: string;
    mark?: string;
    // By mission id.
    missions: Record<string, ResolvedMissionPresentation>;
    upcoming?: ResolvedUpcomingCampaign;
    // Its file announces it as not ready yet but cannot be used, or cannot be read at all: there is nothing to show,
    // and it is still not open.
    closed?: true;
}

/** Everything the pack's missions folder gave, by campaign id. */
export type MissionPresentations = Record<string, ResolvedCampaignPresentation>;

// As little of the above as the two functions below read, so either takes what main made or the renderer's read-only copy.
type PlaceSource = Readonly<Record<string, { readonly place?: PresentationPlace; readonly missions: Readonly<Record<string, { readonly place?: PresentationPlace }>> }>>;

export function countMissionPresentations(presentations: PlaceSource | undefined): number {
    return Object.values(presentations ?? {}).reduce((count, campaign) => count + Object.keys(campaign.missions).length, 0);
}

// ---- places ----

// The planet scene's own table of places (the pack's planets/placements.json): by campaign id, then by mission id
// or "*" for any mission of the campaign, a world body and maybe a site. Its "home" entry is a place itself.
const HOME = "home";
const ANY = "*";

const worldPlace = (place: PresentationPlace) => (place.site === undefined ? { body: place.planet } : { body: place.planet, site: place.site });

/**
 * The planet scene's table with the places the mission files name laid over it, entry by entry: a mission file's
 * place replaces the table's entry for that mission, and a campaign file's place replaces the table's "*" entry for
 * that campaign. Everything else in the table is kept, so the scene goes on working with only the table, with only
 * the files, or with both. The table given is not changed.
 */
export function mergeMissionPlaces<T extends Record<string, unknown>>(table: T, presentations: PlaceSource | undefined): T {
    const merged: Record<string, unknown> = { ...table };
    for (const [campaignId, campaign] of Object.entries(presentations ?? {})) {
        if (campaignId === HOME || campaignId === "__proto__") continue;
        const places: Record<string, { body: string; site?: string }> = {};
        for (const [missionId, mission] of Object.entries(campaign.missions)) {
            if (mission.place && missionId !== ANY && missionId !== "__proto__") places[missionId] = worldPlace(mission.place);
        }
        if (campaign.place) places[ANY] = worldPlace(campaign.place);
        if (Object.keys(places).length === 0) continue;
        const entry = Object.hasOwn(table, campaignId) ? table[campaignId] : undefined;
        // An entry that is itself a place, as "home" is, is not a campaign's.
        const named = entry && typeof entry === "object" && typeof (entry as { body?: unknown }).body !== "string" ? (entry as Record<string, unknown>) : {};
        merged[campaignId] = { ...named, ...places };
    }

    return merged as T;
}
