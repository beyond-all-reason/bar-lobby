// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import ImageCarousel from "@renderer/components/premium/ImageCarousel.vue";

describe("the image carousel", () => {
    let carousel: ReturnType<typeof mount>;
    const open = (...images: string[]) => (carousel = mount(ImageCarousel, { props: { images } }));
    const shown = () => carousel.find(".picture").attributes("src");
    const wait = async (ms: number) => {
        vi.advanceTimersByTime(ms);
        await nextTick();
    };

    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => {
        carousel.unmount();
        vi.useRealTimers();
    });

    it("moves on by itself and starts over after the last", async () => {
        open("a", "b");
        await wait(6000);
        expect(shown()).toBe("b");
        await wait(6000);
        expect(shown()).toBe("a");
    });

    it("goes round either way on its arrows, and to a picture on its dot", async () => {
        open("a", "b", "c");
        await carousel.find(".previous").trigger("click");
        expect(shown()).toBe("c");
        await carousel.find(".next").trigger("click");
        expect(shown()).toBe("a");
        await carousel.findAll(".dot")[1].trigger("click");
        expect(shown()).toBe("b");
    });

    it("gives a picture picked by hand its full time", async () => {
        open("a", "b", "c");
        await wait(5000);
        await carousel.find(".next").trigger("click");
        await wait(5000);
        expect(shown()).toBe("b");
    });

    it("waits while the pointer is on it", async () => {
        open("a", "b");
        await carousel.trigger("mouseenter");
        await wait(20000);
        expect(shown()).toBe("a");
        await carousel.trigger("mouseleave");
        await wait(6000);
        expect(shown()).toBe("b");
    });

    it("has no controls for a single picture", () => {
        open("a");
        expect(carousel.findAll("button")).toHaveLength(0);
    });
});
