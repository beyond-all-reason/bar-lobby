// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The necklace's pearls for the track on show: every mission of it, in order. Shared by the screens that draw the
// necklace. A mission won can be gone back to; one not reached yet is laid out but locked. In dev mode none is
// locked: every mission answers, so one the save has not reached can be opened. The content has no planets or ranks
// per mission yet: every pearl takes the placeholder planet, two letters of its mission's title, and no rank.

import { computed } from "vue";
import { useContentText } from "@renderer/composables/useContentText";
import { entries } from "@renderer/logic/campaign-flow";
import { settingsStore } from "@renderer/store/settings.store";
import type { Pearl } from "@renderer/components/ui/UiNecklace.vue";
import { DIFFICULTIES, type Difficulty } from "@shared/content/schema/common";

/** The pearls, for a component's setup (the titles are read in the lobby's language). */
export function usePearls() {
    const text = useContentText();
    return computed<Pearl[]>(() =>
        entries.value.map((entry) => {
            const title = text(entry.titleKey, ...entry.language);
            return {
                n: entry.number,
                label: `${entry.number} · ${title}`,
                planet: "other",
                code: title.slice(0, 2).toUpperCase(),
                rank: 0,
                // A won mission that is not replayable is no longer available to play, and can still be looked at.
                locked: !settingsStore.devMode && !entry.available && !entry.completed,
            };
        })
    );
}

/** A pearl answers with its mission's number: this turns it back into the mission's id. */
export function pearlSelect(to: (id: string) => void) {
    return (n: number) => {
        const entry = entries.value.find((e) => e.number === n);
        if (entry) to(entry.id);
    };
}

/** A difficulty's rank: how many diamonds it fills, easiest (none) first. */
export function rankOf(difficulty: Difficulty): 0 | 1 | 2 | 3 {
    return Math.min(3, Math.max(0, DIFFICULTIES.indexOf(difficulty))) as 0 | 1 | 2 | 3;
}
