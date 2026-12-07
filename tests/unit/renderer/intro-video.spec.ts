// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sequence } = vi.hoisted(() => ({ sequence: { clips: [] as string[] } }));

vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { introSequence: () => sequence.clips } }));

import IntroVideo from "@renderer/components/misc/IntroVideo.vue";

const play = vi.fn<() => Promise<void>>();

function currentSrc(wrapper: ReturnType<typeof mount>) {
    return wrapper.find("video").attributes("src");
}

describe("IntroVideo", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        play.mockReset().mockResolvedValue(undefined);
        vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
        vi.spyOn(HTMLMediaElement.prototype, "duration", "get").mockReturnValue(5);
        sequence.clips = ["bar://publisher.mp4", "bar://studio.mp4", "bar://game.mp4"];
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("plays the clips in order and completes a second before the last one ends", async () => {
        const wrapper = mount(IntroVideo);
        await flushPromises();
        expect(currentSrc(wrapper)).toBe("bar://publisher.mp4");

        await wrapper.find("video").trigger("ended");
        await flushPromises();
        expect(currentSrc(wrapper)).toBe("bar://studio.mp4");

        await wrapper.find("video").trigger("ended");
        await flushPromises();
        expect(currentSrc(wrapper)).toBe("bar://game.mp4");
        expect(wrapper.emitted("complete")).toBeUndefined();

        vi.advanceTimersByTime(4000);
        expect(wrapper.emitted("complete")).toHaveLength(1);
    });

    it("skips the whole intro on a click, completing once", async () => {
        const wrapper = mount(IntroVideo);
        await flushPromises();

        await wrapper.find("video").trigger("click");
        await wrapper.find("video").trigger("ended");
        vi.runAllTimers();

        expect(wrapper.emitted("complete")).toHaveLength(1);
    });

    it("moves past a clip that cannot play", async () => {
        play.mockRejectedValueOnce(new Error("unsupported"));
        const wrapper = mount(IntroVideo);
        await flushPromises();

        expect(currentSrc(wrapper)).toBe("bar://studio.mp4");
        expect(wrapper.emitted("complete")).toBeUndefined();
    });

    it("completes at once with nothing to play", async () => {
        sequence.clips = [];
        const wrapper = mount(IntroVideo);
        await flushPromises();

        expect(wrapper.emitted("complete")).toHaveLength(1);
    });
});
