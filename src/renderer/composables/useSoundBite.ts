// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { onBeforeUnmount, toValue, watch, type MaybeRefOrGetter } from "vue";
import { soundBites } from "@renderer/audio/sound-bites";

/**
 * Plays the sound bite of whatever is on show, for as long as it is: `url` is its sound, if it has one, and `shown`
 * tells one thing on show from the next, such as the number of a spoken line. When either changes the sound
 * playing is stopped and the new one, if there is one, is played; leaving the component stops it too.
 */
export function useSoundBite(url: MaybeRefOrGetter<string | undefined>, shown: MaybeRefOrGetter<unknown>) {
    watch(
        [() => toValue(url), () => toValue(shown)],
        ([now]) => {
            if (now) soundBites.play(now);
            else soundBites.stop();
        },
        { immediate: true }
    );
    onBeforeUnmount(() => soundBites.stop());
}
