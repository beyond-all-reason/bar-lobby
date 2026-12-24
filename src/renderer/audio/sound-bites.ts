// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The sound bite that goes with a spoken line: one at a time, each replacing the one before. It is streamed from
// its URL when asked for, not loaded ahead, and plays at the sound effects volume as it is when it starts.

import { Howl } from "howler";
import { settingsStore } from "@renderer/store/settings.store";

let playing: Howl | undefined;

function stop() {
    playing?.stop();
    playing?.unload();
    playing = undefined;
}

export const soundBites = {
    /** Plays the sound at this URL in place of the one playing. Nothing plays with the sound effects volume at zero. */
    play(url: string, ended?: () => void) {
        stop();
        const volume = settingsStore.sfxVolume / 100;
        if (!(volume > 0)) return;
        // Said outright: main encodes a file's whole path into its URL, which is not where the format is looked for.
        const format = /\.([A-Za-z0-9]+)$/.exec(url)?.[1].toLowerCase();
        const bite = new Howl({ src: [url], format: format ? [format] : undefined, html5: true, volume: Math.min(1, volume) });
        // Howler reports the end a moment late: by then another may be playing.
        bite.once("end", () => playing === bite && ended?.());
        playing = bite;
        bite.play();
    },
    stop,
};
