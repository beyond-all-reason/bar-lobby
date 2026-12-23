// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import SearchBox from "@renderer/components/controls/SearchBox.vue";
import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("SearchBox", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("debounces input emissions by 200ms", async () => {
        const wrapper = mount(SearchBox, { props: { modelValue: "" } });
        const input = wrapper.get("input");

        await input.setValue("a");
        vi.advanceTimersByTime(100);
        await input.setValue("al");
        vi.advanceTimersByTime(199);

        expect(wrapper.emitted("update:modelValue")).toBeUndefined();

        vi.advanceTimersByTime(1);

        expect(wrapper.emitted("update:modelValue")).toEqual([["al"]]);
    });

    it("cancels a pending debounce when cleared via the clear button", async () => {
        const wrapper = mount(SearchBox, { props: { modelValue: "existing" } });
        const input = wrapper.get("input");

        await input.setValue("existing query");
        vi.advanceTimersByTime(100);

        await wrapper.get("button.clear").trigger("mousedown");
        vi.advanceTimersByTime(250);

        expect(wrapper.emitted("update:modelValue")).toEqual([[""]]);
        expect((input.element as HTMLInputElement).value).toBe("");
    });

    it("cancels a pending debounce and resets the input element on Escape", async () => {
        const wrapper = mount(SearchBox, { props: { modelValue: "" } });
        const input = wrapper.get("input");

        await input.setValue("comet");
        vi.advanceTimersByTime(50);

        await input.trigger("keydown", { key: "Escape" });
        vi.advanceTimersByTime(250);

        expect(wrapper.emitted("update:modelValue")).toEqual([[""]]);
        expect((input.element as HTMLInputElement).value).toBe("");
    });

    it("does not emit after unmounting with a pending debounce", async () => {
        const wrapper = mount(SearchBox, { props: { modelValue: "" } });
        const input = wrapper.get("input");

        await input.setValue("stale");
        wrapper.unmount();
        vi.advanceTimersByTime(250);

        expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    });
});
