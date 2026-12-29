// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { defineComponent, h, KeepAlive, nextTick, ref } from "vue";

// A stand-in for the player: no sound is made, only what was asked of it is kept.
const { made } = vi.hoisted(() => ({
    made: [] as { options: Record<string, unknown>; once: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; unload: ReturnType<typeof vi.fn> }[],
}));
vi.mock("howler", () => ({
    Howl: class {
        once = vi.fn();
        play = vi.fn();
        stop = vi.fn();
        unload = vi.fn();
        constructor(public options: Record<string, unknown>) {
            made.push(this);
        }
    },
}));

import { soundBites } from "@renderer/audio/sound-bites";
import { useModalStack } from "@renderer/composables/useModalStack";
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
});

const finish = (sound: (typeof made)[number]) => sound.once.mock.calls[0][1]();

it("reports the end of the sound playing, and not of one already replaced", () => {
    const ended = vi.fn();
    soundBites.play(FIRST, ended);
    soundBites.play(SECOND, ended);

    finish(made[0]);
    expect(ended).not.toHaveBeenCalled();
    finish(made[1]);
    expect(ended).toHaveBeenCalledTimes(1);
});

describe("useSoundBite", () => {
    const url = ref<string | undefined>();
    const shown = ref(0);
    const held = ref(false);
    const modalOpen = ref(false);
    const ended = vi.fn();
    const Screen = defineComponent({
        setup() {
            useSoundBite(url, shown, ended, held);
            useModalStack(modalOpen);
            return () => h("div");
        },
    });

    beforeEach(() => {
        url.value = undefined;
        shown.value = 0;
        held.value = false;
        modalOpen.value = false;
        ended.mockClear();
    });

    function useFakeTimers() {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        onTestFinished(() => void vi.useRealTimers());
    }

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

    it.each([
        ["it is held", held],
        ["a modal is open", modalOpen],
    ])("does not report a sound's end while %s, and reports it once, a pause after", async (_, waiting) => {
        useFakeTimers();
        url.value = FIRST;
        const screen = mount(Screen);

        // Set during the pause, it stops the pause.
        finish(made[0]);
        await nextTick();
        waiting.value = true;
        await vi.runAllTimersAsync();
        expect(ended).not.toHaveBeenCalled();

        waiting.value = false;
        await nextTick();
        expect(ended).not.toHaveBeenCalled();
        await vi.runAllTimersAsync();
        expect(ended).toHaveBeenCalledTimes(1);

        waiting.value = true;
        await nextTick();
        waiting.value = false;
        await vi.runAllTimersAsync();
        expect(ended).toHaveBeenCalledTimes(1);
        screen.unmount();
    });

    it("is silent while its view is kept alive off screen, and plays what is on show again when it is back", async () => {
        useFakeTimers();
        url.value = FIRST;
        const away = ref(false);
        const view = mount(() => h(KeepAlive, () => (away.value ? h("p") : h(Screen))));
        expect(made).toHaveLength(1);

        // Left during the pause: the pause is over with it.
        finish(made[0]);
        await nextTick();
        away.value = true;
        await vi.runAllTimersAsync();
        expect(made[0].stop).toHaveBeenCalledTimes(1);
        expect(ended).not.toHaveBeenCalled();

        url.value = SECOND;
        await nextTick();
        expect(made).toHaveLength(1);

        away.value = false;
        await nextTick();
        expect(made.at(-1)!.options.src).toEqual([SECOND]);
        finish(made.at(-1)!);
        await vi.runAllTimersAsync();
        expect(ended).toHaveBeenCalledTimes(1);
        view.unmount();
    });
});
