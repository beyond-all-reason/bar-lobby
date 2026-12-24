// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";

// A stand-in for the player: no sound is made, only what was asked of it is kept.
const { made } = vi.hoisted(() => ({ made: [] as { options: Record<string, unknown>; play: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; unload: ReturnType<typeof vi.fn> }[] }));
vi.mock("howler", () => ({
    Howl: class {
        play = vi.fn();
        stop = vi.fn();
        unload = vi.fn();
        constructor(public options: Record<string, unknown>) {
            made.push(this);
        }
    },
}));

import { soundBites } from "@renderer/audio/sound-bites";
import { useSoundBite } from "@renderer/composables/useSoundBite";
import { settingsActions } from "@renderer/store/settings.store";
import type { Settings } from "@main/services/settings.service";

const FIRST = "bar://C%3A%5Cpack%5Cmissions%5Csample-campaign%5Cmission01%5Cline-01.ogg";
const SECOND = "bar://C%3A%5Cpack%5Cmissions%5Csample-campaign%5Cmission01%5Cline-02.MP3";

const volume = (sfxVolume: number) => settingsActions.changed({ sfxVolume } as Partial<Settings>);

beforeEach(() => {
    soundBites.stop();
    made.length = 0;
    volume(40);
});

describe("sound bites", () => {
    it("plays a sound from its URL at the sound effects volume, naming its format", () => {
        soundBites.play(FIRST);

        expect(made).toHaveLength(1);
        expect(made[0].options).toEqual({ src: [FIRST], format: ["ogg"], html5: true, volume: 0.4 });
        expect(made[0].play).toHaveBeenCalledTimes(1);

        soundBites.play(SECOND);
        expect(made[1].options.format).toEqual(["mp3"]);
    });

    it("stops and lets go of the sound playing before it plays another, and when told to stop", () => {
        soundBites.play(FIRST);
        soundBites.play(SECOND);

        expect(made[0].stop).toHaveBeenCalledTimes(1);
        expect(made[0].unload).toHaveBeenCalledTimes(1);
        expect(made[1].stop).not.toHaveBeenCalled();

        soundBites.stop();
        expect(made[1].stop).toHaveBeenCalledTimes(1);
        // Nothing is playing: stopping again asks nothing of anything.
        soundBites.stop();
        expect(made[1].stop).toHaveBeenCalledTimes(1);
    });

    it("plays nothing with the sound effects volume at zero, and still stops what was playing", () => {
        soundBites.play(FIRST);
        volume(0);
        soundBites.play(SECOND);

        expect(made).toHaveLength(1);
        expect(made[0].stop).toHaveBeenCalledTimes(1);
    });

    it("says when a sound has played to its end", () => {
        const ended = vi.fn();
        soundBites.play(FIRST, ended);
        expect(ended).not.toHaveBeenCalled();

        (made[0].options.onend as () => void)();
        expect(ended).toHaveBeenCalledTimes(1);
    });
});

describe("useSoundBite", () => {
    const url = ref<string | undefined>();
    const shown = ref(0);
    const Screen = defineComponent({
        setup() {
            useSoundBite(url, shown);
            return () => h("div");
        },
    });

    beforeEach(() => {
        url.value = undefined;
        shown.value = 0;
    });

    it("plays the sound of what is on show from the start, and the next one when it changes", async () => {
        url.value = FIRST;
        const screen = mount(Screen);
        expect(made.map((sound) => sound.options.src)).toEqual([[FIRST]]);

        url.value = SECOND;
        shown.value = 1;
        await nextTick();
        expect(made.map((sound) => sound.options.src)).toEqual([[FIRST], [SECOND]]);
        expect(made[0].stop).toHaveBeenCalled();
        screen.unmount();
    });

    it("stops the sound when what is on show has none, and plays the same sound again for another thing on show", async () => {
        url.value = FIRST;
        const screen = mount(Screen);

        url.value = undefined;
        shown.value = 1;
        await nextTick();
        expect(made).toHaveLength(1);
        expect(made[0].stop).toHaveBeenCalledTimes(1);

        url.value = FIRST;
        shown.value = 2;
        await nextTick();
        shown.value = 3;
        await nextTick();
        expect(made.map((sound) => sound.options.src)).toEqual([[FIRST], [FIRST], [FIRST]]);
        screen.unmount();
    });

    it("stops the sound when the screen is left", () => {
        url.value = FIRST;
        const screen = mount(Screen);
        screen.unmount();

        expect(made[0].stop).toHaveBeenCalledTimes(1);
    });

    it("says a sound has ended after a pause, unless something else is on show or the screen is left by then", async () => {
        vi.useFakeTimers();
        const ended = vi.fn();
        const screen = mount(
            defineComponent({
                setup() {
                    useSoundBite(url, shown, ended);
                    return () => h("div");
                },
            })
        );
        const finish = () => (made[made.length - 1].options.onend as () => void)();

        url.value = FIRST;
        await nextTick();
        finish();
        expect(ended).not.toHaveBeenCalled();
        vi.runAllTimers();
        expect(ended).toHaveBeenCalledTimes(1);

        finish();
        shown.value = 1;
        await nextTick();
        vi.runAllTimers();
        expect(ended).toHaveBeenCalledTimes(1);

        finish();
        screen.unmount();
        vi.runAllTimers();
        expect(ended).toHaveBeenCalledTimes(1);
        vi.useRealTimers();
    });
});
