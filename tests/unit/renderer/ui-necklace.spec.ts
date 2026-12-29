// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import UiNecklace, { type Pearl } from "@renderer/components/ui/UiNecklace.vue";

// As many pearls as asked for, all open and none won.
const row = (count: number): Pearl[] => Array.from({ length: count }, (_, index) => ({ n: index + 1, label: `${index + 1} · Sample`, planet: "other", code: "SA", rank: 0 }));
const numbersOf = (drawn: ReturnType<typeof mount>) => drawn.findAll(".pearl .number").map((number) => Number(number.text()));

describe("the necklace", () => {
    it("selects a mission at a click on its pearl, but not a locked one", async () => {
        const pearls = row(2);
        pearls[1].locked = true;
        const drawn = mount(UiNecklace, { props: { pearls, next: 1, shown: 1 } });
        const [open, locked] = drawn.findAll(".pearl");

        await locked.trigger("click");
        expect(drawn.emitted("select")).toBeUndefined();
        await open.trigger("click");
        expect(drawn.emitted("select")).toEqual([[1]]);
    });

    it("shows the last seven of a longer row, and steps back and forward a mission at a time", async () => {
        const drawn = mount(UiNecklace, { props: { pearls: row(10), next: 10, shown: 10 } });
        expect(numbersOf(drawn)).toEqual([4, 5, 6, 7, 8, 9, 10]);
        expect(drawn.find(".step.newer").exists()).toBe(false);

        await drawn.find(".step.older").trigger("click");
        expect(numbersOf(drawn)).toEqual([3, 4, 5, 6, 7, 8, 9]);

        await drawn.find(".step.older").trigger("click");
        await drawn.find(".step.older").trigger("click");
        expect(numbersOf(drawn)).toEqual([1, 2, 3, 4, 5, 6, 7]);
        expect(drawn.find(".step.older").exists()).toBe(false);

        await drawn.find(".step.newer").trigger("click");
        expect(numbersOf(drawn)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    });
});
