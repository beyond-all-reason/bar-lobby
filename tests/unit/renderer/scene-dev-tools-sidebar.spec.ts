// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The debug sidebar's part in a scene driver's development tools: a button for each one registered, which opens it
// through what the app provides. The tools here are made up.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, reactive, ref } from "vue";
import type { Ref } from "vue";
import { enableAutoUnmount, shallowMount } from "@vue/test-utils";

vi.mock("vue-router", () => ({
    useRouter: () => ({ currentRoute: { value: { path: "/" } }, getRoutes: () => [], replace: vi.fn() }),
}));
vi.mock("@renderer/store/infos.store", () => ({ infosStore: { branding: undefined, features: { officialContent: false } } }));

import DebugSidebar from "@renderer/components/misc/DebugSidebar.vue";
import { registerSceneDevTool, registerSceneDriver, resetSceneDriver } from "@renderer/logic/scene-driver";
import type { SceneDriver, SceneReport } from "@renderer/logic/scene-driver";

const panel = defineComponent({ setup: () => () => h("aside") });

/** A driver that can draw the scene, or says it cannot. */
const driverThat = (usable: Ref<boolean>): SceneDriver => ({
    usable,
    ready: ref(true),
    report: ref<SceneReport>({ to: null, phase: "arrived", approach: 1, travelling: false }),
    show: () => undefined,
    skip: () => undefined,
    sameBody: () => true,
    canvas: { render: () => null },
    canvasKey: ref<string | undefined>("one"),
});

function mountSidebar() {
    const open = reactive<Record<string, boolean>>({});
    const wrapper = shallowMount(DebugSidebar, {
        global: { provide: { sceneDevToolsOpen: open, serverSettingsOpen: ref(false) }, renderStubDefaultSlot: true },
    });
    const button = (label: string) => wrapper.findAll("button-stub").find((stub) => stub.text() === label);

    return { open, button };
}

enableAutoUnmount(afterEach);

describe("scene development tools in the debug sidebar", () => {
    beforeEach(() => resetSceneDriver());

    it("has a button for each registered tool while the scene can be drawn, and opens that tool alone when it is pressed", async () => {
        registerSceneDriver(driverThat(ref(true)));
        registerSceneDevTool({ id: "first", label: "First tool", panel });
        registerSceneDevTool({ id: "second", label: "Second tool", panel });
        const { open, button } = mountSidebar();

        expect(button("First tool")).toBeDefined();
        await button("Second tool")!.trigger("click");

        expect(open).toEqual({ second: true });
    });

    it("has no button for a tool while the scene cannot be drawn, and has it once it can", async () => {
        const usable = ref(false);
        registerSceneDriver(driverThat(usable));
        registerSceneDevTool({ id: "first", label: "First tool", panel });
        const { button } = mountSidebar();

        expect(button("First tool")).toBeUndefined();

        usable.value = true;
        await nextTick();

        expect(button("First tool")).toBeDefined();
    });

    it("has no button for a tool when nothing draws the scene", () => {
        registerSceneDevTool({ id: "first", label: "First tool", panel });
        const { button } = mountSidebar();

        expect(button("First tool")).toBeUndefined();
    });

    it("has no such button when none is registered", () => {
        const { open, button } = mountSidebar();

        expect(button("First tool")).toBeUndefined();
        expect(open).toEqual({});
    });
});
