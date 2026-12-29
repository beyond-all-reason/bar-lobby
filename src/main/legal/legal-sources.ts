// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { Value } from "@sinclair/typebox/value";
import { logger } from "@main/utils/logger";
import { FALLBACK_LOCALE } from "@shared/content/content-text";
import { LEGAL_DOCUMENT_IDS, LegalManifest, type LegalDocumentId } from "@shared/legal";
import bundledManifest from "./documents/manifest.json";

const log = logger("legal-sources.ts");

export type LegalTexts = Record<LegalDocumentId, { version: string; texts: Record<string, string> }>;

/**
 * Somewhere the documents can come from. Gives undefined when it has none, and throws when what it has can't be
 * used. How the real documents are delivered isn't decided; a folder the install ships or a download would each
 * be another source, listed ahead of the bundled one.
 */
export type LegalSource = { name: string; load: () => Promise<LegalTexts | undefined> };

// `files` is keyed by path within the set, such as `eula/en.md`.
export function readLegalSet(manifest: unknown, files: Record<string, string>): LegalTexts {
    if (!Value.Check(LegalManifest, manifest)) {
        const problems = [...Value.Errors(LegalManifest, manifest)].map(({ path, message }) => `${path || "/"}: ${message}`);
        throw new Error(`manifest.json: ${problems.join("; ")}`);
    }

    return Object.fromEntries(
        LEGAL_DOCUMENT_IDS.map((id) => {
            const texts: Record<string, string> = {};
            for (const [file, text] of Object.entries(files)) {
                const locale = new RegExp(`^${id}/([^/]+)\\.md$`).exec(file)?.[1];
                if (locale && text.trim()) texts[locale] = text;
            }
            if (!Object.hasOwn(texts, FALLBACK_LOCALE)) throw new Error(`${id} has no ${FALLBACK_LOCALE} text`);

            return [id, { version: manifest[id].version, texts }];
        })
    ) as LegalTexts;
}

const bundledFiles = import.meta.glob<string>("./documents/*/*.md", { eager: true, import: "default", query: "?raw" });

export const bundledSource: LegalSource = {
    name: "bundled",
    load: async () => readLegalSet(bundledManifest, Object.fromEntries(Object.entries(bundledFiles).map(([file, text]) => [file.replace("./documents/", ""), text]))),
};

// The first usable set is used whole, never mixed with another's.
export async function loadLegalTexts(sources: readonly LegalSource[] = [bundledSource]): Promise<LegalTexts> {
    for (const source of sources) {
        try {
            const texts = await source.load();
            if (texts) {
                log.info(`Legal documents from the ${source.name} source: ${LEGAL_DOCUMENT_IDS.map((id) => `${id} ${texts[id].version}`).join(", ")}`);

                return texts;
            }
        } catch (err) {
            log.error(`The ${source.name} legal documents can't be used: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    throw new Error("No source has usable legal documents");
}
