// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { useTimeoutFn } from "@vueuse/core";
import { onActivated, onBeforeUnmount, onDeactivated, ref, toValue, watch, type MaybeRefOrGetter } from "vue";
import { soundBites } from "@renderer/audio/sound-bites";
import { isAnyModalOpen } from "@renderer/composables/useModalStack";

const PAUSE_MS = 500;

/**
 * Plays the sound bite of whatever is on show, for as long as it is: `url` is its sound, if it has one, and `shown`
 * tells one thing on show from the next, such as the number of a spoken line. When either changes the sound
 * playing is stopped and the new one, if there is one, is played; leaving the component stops it too. A view kept
 * alive off screen is silent, and plays the sound of what is on show from its start when it is back.
 *
 * `ended` is called a short pause after a sound has played to its end. While a modal is open, or `held` is true, it
 * is not called: the pause starts once neither is so.
 */
export function useSoundBite(url: MaybeRefOrGetter<string | undefined>, shown: MaybeRefOrGetter<unknown>, ended: () => void = () => undefined, held: MaybeRefOrGetter<boolean | undefined> = false) {
    let onScreen = true;
    // The sound has played to its end, and `ended` is still to be called for it.
    const due = ref(false);
    const pause = useTimeoutFn(
        () => {
            due.value = false;
            ended();
        },
        PAUSE_MS,
        { immediate: false }
    );
    watch(
        () => due.value && !isAnyModalOpen.value && !toValue(held),
        (go) => (go ? pause.start() : pause.stop())
    );

    function silence() {
        due.value = false;
        pause.stop();
        soundBites.stop();
    }
    function play() {
        if (!onScreen) return;
        const now = toValue(url);
        due.value = false;
        pause.stop();
        if (now) soundBites.play(now, () => (due.value = true));
        else soundBites.stop();
    }
    watch([() => toValue(url), () => toValue(shown)], play, { immediate: true });

    // Also called when the component is first mounted, with its sound already playing.
    onActivated(() => {
        if (onScreen) return;
        onScreen = true;
        play();
    });
    onDeactivated(() => {
        onScreen = false;
        silence();
    });
    onBeforeUnmount(silence);
}
