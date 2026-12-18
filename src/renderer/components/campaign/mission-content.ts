// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// What a mission's own content gives the campaign screens to show: its title, its description and its picture. The
// manifest names the title and the description by language key and makes the picture optional, and content may
// leave the description's text empty, so everything but the title can be missing. A screen draws a part only when
// it is here: nothing stands in for a part the content does not have.

import type { MissionEntry } from "@renderer/logic/campaign-flow";
import { resolveContentText, type LanguageTables } from "@shared/content/content-text";

export interface MissionContent {
    title: string;
    description?: string;
    // The manifest's `image`, as a URL.
    pictureUrl?: string;
}

/**
 * Content text that may not be there. A key no language table has comes back from the lookup as the key itself, and
 * a key may be given empty text: both are no text here, so the part it would fill is left out instead of showing a
 * key or an empty box. `tables` runs from the most specific folder to the least, as for resolveContentText.
 */
export function optionalContentText(key: string, locale: string, tables: readonly LanguageTables[]): string | undefined {
    const found = resolveContentText(key, locale, tables);
    return found === key || found.trim() === "" ? undefined : found;
}

/** A mission as the screens show it, in one language. The title is always given, as the content's other pages give it. */
export function missionContentOf(mission: Pick<MissionEntry, "titleKey" | "descriptionKey" | "language" | "imageUrl">, locale: string): MissionContent {
    return {
        title: resolveContentText(mission.titleKey, locale, mission.language),
        description: optionalContentText(mission.descriptionKey, locale, mission.language),
        pictureUrl: mission.imageUrl || undefined,
    };
}
