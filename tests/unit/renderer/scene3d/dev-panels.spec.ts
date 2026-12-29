// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The sky panel of the development tools. How it looks can only be seen on screen.

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import Range from "@renderer/components/controls/Range.vue";
import SettingRow from "@renderer/scene3d/dev/SettingRow.vue";
import SkySettings from "@renderer/scene3d/dev/SkySettings.vue";
import { SKY_DEFAULTS, SKY_KEYS, skyFrom, skyTuning } from "@renderer/scene3d/sky";

describe("the sky panel", () => {
    // The client's button needs the router; a plain button stands in for it.
    const Button = defineComponent({
        inheritAttrs: false,
        props: { disabled: Boolean },
        emits: ["click"],
        setup(props, { slots, attrs, emit }) {
            return () => h("button", { ...attrs, disabled: props.disabled, onClick: () => emit("click") }, slots.default?.());
        },
    });
    let panel: ReturnType<typeof mount> | undefined;
    const open = () => (panel = mount(SkySettings, { props: { modelValue: true }, global: { stubs: { Button } } }));
    const rowOf = (key: string) => panel!.findAllComponents(SettingRow).find((row) => row.findComponent(Range).attributes("data-sky") === key)!;

    afterEach(() => {
        panel?.unmount();
        panel = undefined;
        vi.unstubAllGlobals();
        skyTuning.set = null;
        skyTuning.fromPack = SKY_DEFAULTS;
    });

    it("has a row for every number of the sky, each at the pack's number", () => {
        open();
        for (const key of SKY_KEYS) expect(rowOf(key).props("modelValue"), key).toBe(SKY_DEFAULTS[key]);
    });

    it("copies the sky on show as the text of sky.json", async () => {
        const copied = vi.fn(async (text: string) => void text);
        vi.stubGlobal("navigator", { clipboard: { writeText: copied } });
        open();
        rowOf("dust").vm.$emit("update:modelValue", 0.25);
        await flushPromises();
        await panel!.find('[data-sky="copy"]').trigger("click");
        await flushPromises();
        expect(skyFrom(JSON.parse(copied.mock.calls[0][0]))).toEqual({ stars: { ...SKY_DEFAULTS, dust: 0.25 }, ignored: [] });
    });
});
