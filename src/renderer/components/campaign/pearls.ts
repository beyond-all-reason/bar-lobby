// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The necklace's pearls for the track on show: a pearl for each mission reached, in order, numbered as its mission
// is in the track. Shared by the screens that draw the necklace. A mission won can be gone back to; one not reached
// yet has no pearl. In dev mode every mission has one and answers, so one the save has not reached can be opened.
// The content has no ranks per mission yet: every pearl takes two letters of its mission's title and no rank.
//
// A pearl's planet is the one the pack places its mission on (see @renderer/logic/mission-planets), or the
// placeholder planet where the pack says nothing. Its picture is the pack's texture named for that planet,
// `pearl-<planet id>` (so textures/pearl-<planet id>.webp, or another of the textures' extensions): a small square
// picture of the whole planet, which the necklace cuts to a disc. A planet the pack has no such picture for keeps
// the flat disc. The pearl on show is framed by the pack's texture `necklace-mark` where it has one, and has its ring
// where not.

import { computed } from "vue";
import { useContentText } from "@renderer/composables/useContentText";
import { brandingLogic } from "@renderer/logic/branding";
import { entries, trackBody, type MissionEntry } from "@renderer/logic/campaign-flow";
import { missionPlanetLogic } from "@renderer/logic/mission-planets";
import { settingsStore } from "@renderer/store/settings.store";
import type { Pearl } from "@renderer/components/ui/UiNecklace.vue";
import { DIFFICULTIES, type Difficulty } from "@shared/content/schema/common";

/** The planet of a mission the pack places nowhere: its colour is the token `--planet-other`. */
const PLACEHOLDER_PLANET = "other";
/** In front of a planet's id, the name of the pack's texture that is its picture on a pearl. */
export const PEARL_TEXTURE = "pearl-";
/** The name of the pack's texture that frames the pearl on show. */
export const MARK_TEXTURE = "necklace-mark";
/** The name of the pack's texture the glow behind it is lit through: the action button's. */
export const GLOW_TEXTURE = "tenebrium-burn";

// A won mission that is not replayable is no longer available to play, and can still be looked at.
const reached = (entry: MissionEntry) => settingsStore.devMode || entry.available || entry.completed;

/** The pearls, for a component's setup (the titles are read in the lobby's language). */
export function usePearls() {
    const text = useContentText();
    return computed<Pearl[]>(() =>
        entries.value.filter(reached).map((entry) => {
            const title = text(entry.titleKey, ...entry.language);
            const planet = missionPlanetLogic.of(trackBody.value, entry.id);
            return {
                n: entry.number,
                label: `${entry.number} · ${title}`,
                planet: planet ?? PLACEHOLDER_PLANET,
                picture: planet && brandingLogic.texture(PEARL_TEXTURE + planet),
                code: title.slice(0, 2).toUpperCase(),
                rank: 0,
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
