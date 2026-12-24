// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { onBeforeUnmount, toValue, watch, type MaybeRefOrGetter } from "vue";
import { soundBites } from "@renderer/audio/sound-bites";

// Between the end of one sound and what follows it.
const PAUSE_MS = 500;

/**
 * Plays the sound bite of whatever is on show, for as long as it is: `url` is its sound, if it has one, and `shown`
 * tells one thing on show from the next, such as the number of a spoken line. When either changes the sound
 * playing is stopped and the new one, if there is one, is played; leaving the component stops it too. `ended` is
 * called a short pause after a sound has played to its end, unless something else is on show by then.
 */
export function useSoundBite(url: MaybeRefOrGetter<string | undefined>, shown: MaybeRefOrGetter<unknown>, ended?: () => void) {
    let pause: ReturnType<typeof setTimeout> | undefined;
    watch(
        [() => toValue(url), () => toValue(shown)],
        ([now]) => {
            clearTimeout(pause);
            if (now) soundBites.play(now, ended && (() => (pause = setTimeout(ended, PAUSE_MS))));
            else soundBites.stop();
        },
        { immediate: true }
    );
    onBeforeUnmount(() => {
        clearTimeout(pause);
        soundBites.stop();
    });
}
