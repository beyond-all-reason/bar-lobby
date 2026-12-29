// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { type Static, Type } from "@sinclair/typebox";
import { FALLBACK_LOCALE } from "@shared/content/content-text";

/**
 * The documents a player accepts, in the order they are asked. Without the ones for the client there is no using
 * it; the ones for online can be put off until going online. This is policy, so it is decided here and never by
 * the files a document is delivered in.
 */
export const LEGAL_DOCUMENTS = {
    eula: { requiredFor: "client" },
    tos: { requiredFor: "online" },
    coc: { requiredFor: "online" },
} as const satisfies Record<string, { requiredFor: "client" | "online" }>;

export type LegalDocumentId = keyof typeof LEGAL_DOCUMENTS;
export const LEGAL_DOCUMENT_IDS = Object.keys(LEGAL_DOCUMENTS) as LegalDocumentId[];

// Only ever compared for being the same. Changing it asks every player again, so a fixed typo or a new
// translation keeps it.
const ManifestEntry = Type.Object({ version: Type.String({ pattern: "^\\S+$" }) });

/**
 * `manifest.json` of a set of documents, beside one `<id>/<locale>.md` per document and language. It has to name
 * every document, so that a set delivered without one is refused rather than leaving a document unasked.
 */
export const LegalManifest = Type.Object({ eula: ManifestEntry, tos: ManifestEntry, coc: ManifestEntry } satisfies Record<LegalDocumentId, typeof ManifestEntry>);
export type LegalManifest = Static<typeof LegalManifest>;

export type LegalDocument = {
    id: LegalDocumentId;
    version: string;
    // Markdown by locale. There is always English.
    texts: Record<string, string>;
    // The version last accepted, which may be an older one.
    acceptedVersion?: string;
    // The version last put off with "Not now".
    postponedVersion?: string;
};

export type LegalFailure =
    // No source has a usable set of documents.
    | "load_failed"
    // Not the version in use, or a document this client doesn't ask for.
    | "invalid_document"
    | "save_failed";

export const isAccepted = (document: LegalDocument) => document.acceptedVersion === document.version;

// The text to show and the locale it is in: the one asked for, else its base language, else English.
export function legalText({ texts }: Pick<LegalDocument, "texts">, locale: string): { text: string; locale: string } {
    const found = [locale, locale.split("-")[0]].find((candidate) => Object.hasOwn(texts, candidate)) ?? FALLBACK_LOCALE;

    return { text: texts[found], locale: found };
}
