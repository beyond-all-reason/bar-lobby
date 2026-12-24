// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The conversation of a briefing or a debrief, stepped through a line at a time. The mission's content has no
// conversations: the lines come from the pack's presentation material for the mission, when it has any, and a
// screen without lines draws no speaker. A line with nothing in it is not a line.
//
// A conversation is said once: past its last line, or skipped, it is over, and nothing is being said until it is
// started again. The log lists the lines shown so far, in order, and all of them once the conversation is over, so
// what was said or skipped can still be read.

import { computed, readonly, ref, toValue, type MaybeRefOrGetter } from "vue";

export interface SpokenLine {
    // Who says it, as the player reads it.
    name: string;
    line: string;
    // What tells one speaker from another, when two may share a name. The name when left out.
    speaker?: string;
    portraitUrl?: string;
    // The sound bite that goes with the line.
    soundUrl?: string;
    // A picture shown while the line is said.
    pictureUrl?: string;
}

const speakerOf = (spoken: SpokenLine) => spoken.speaker ?? spoken.name;

/** The lines of a conversation that are said: every one with something in it. */
export function spokenLinesOf(lines: readonly SpokenLine[] | undefined): SpokenLine[] {
    return (lines ?? []).filter((spoken) => spoken.line.trim() !== "");
}

export function useSpokenLines(lines: MaybeRefOrGetter<readonly SpokenLine[] | undefined>) {
    const all = computed(() => spokenLinesOf(toValue(lines)));
    // Everyone who speaks, in the order they first do: the participants UiSpeaker draws under the portrait.
    const speakers = computed(() => [...new Set(all.value.map(speakerOf))]);
    const step = ref(0);
    const over = ref(false);
    // The lines can change under the step, so it is held inside them.
    const at = computed(() => Math.min(step.value, all.value.length - 1));
    /** The line being said, with everything it came with. None when there is no conversation, or it is over. */
    const spoken = computed<SpokenLine | undefined>(() => (over.value ? undefined : all.value[at.value]));

    /** The line being said, as UiSpeaker's props. None when there is no conversation, or it is over. */
    const said = computed(() => {
        const now = spoken.value;
        return now && { name: now.name, line: now.line, participants: speakers.value.length, speaking: speakers.value.indexOf(speakerOf(now)) + 1 };
    });

    /**
     * What the log lists: the lines shown so far, in the order they were, the one being said last. Every line once
     * the conversation is over, the skipped ones too.
     */
    const heard = computed<SpokenLine[]>(() => (over.value ? all.value : all.value.slice(0, at.value + 1)));

    return {
        said,
        spoken,
        heard,
        /** Which line is being said, from 0. */
        at,
        /** Moves on by itself once a line has been heard. The last line stays until the player moves on. */
        heardOut() {
            if (at.value + 1 < all.value.length) step.value = at.value + 1;
        },
        /** The conversation has been said to its end, or skipped. */
        over: readonly(over),
        /** To the next line. Past the last line the conversation is over: false then, and nothing more is said. */
        next(): boolean {
            if (over.value) return false;
            if (at.value + 1 >= all.value.length) {
                over.value = true;
                return false;
            }
            step.value = at.value + 1;
            return true;
        },
        /** Skips what is left of the conversation. */
        end() {
            over.value = true;
        },
        /** From the first line again, with nothing shown yet but that line. */
        restart() {
            step.value = 0;
            over.value = false;
        },
    };
}
