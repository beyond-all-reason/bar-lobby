// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The development tools a scene driver brings: in development mode the app draws the panel of each one registered
// and keeps which are open, for the debug sidebar to set. The tools here are made up.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import type { Ref } from "vue";
import { enableAutoUnmount, shallowMount } from "@vue/test-utils";

Object.defineProperty(window, "barNavigation", { value: { onNavigateTo: vi.fn() }, writable: true });

vi.mock("@renderer/store/settings.store", () => ({ settingsStore: { isInitialized: true, skipIntro: true, devMode: true } }));
vi.mock("@renderer/router", () => ({ router: { currentRoute: { value: { path: "/" } }, push: vi.fn(), replace: vi.fn() } }));
vi.mock("@renderer/store/infos.store", () => ({ infosStore: { lobby: { version: "1.2.3" } } }));
vi.mock("@renderer/store/battle.store", () => ({ battleStore: { isLobbyOpened: false, isSelectingGameMode: false } }));
vi.mock("@renderer/store/me.store", () => ({ me: {} }));
vi.mock("@renderer/store/connection.store", () => ({ connectionStore: { isAuthenticated: true, isConnected: true, isReconnecting: false } }));
vi.mock("@renderer/store/tachyon.store", () => ({ tachyonStore: {} }));
vi.mock("@renderer/utils/play-random-music", () => ({ playRandomMusic: vi.fn() }));
vi.mock("@renderer/composables/useGlobalKeybindings", () => ({ useGlobalKeybindings: vi.fn() }));
vi.mock("vue-router", () => ({
    useRouter: () => ({ currentRoute: { value: { meta: {} } }, push: vi.fn(), beforeEach: vi.fn(), afterEach: vi.fn() }),
}));

import App from "@renderer/App.vue";
import { registerSceneDevTool, registerSceneDriver, resetSceneDriver } from "@renderer/logic/scene-driver";
import type { SceneDriver, SceneReport } from "@renderer/logic/scene-driver";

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

const panelOf = (name: string) =>
    defineComponent({
        name,
        props: { modelValue: Boolean },
        emits: ["update:modelValue"],
        setup: () => () => h("aside"),
    });

// Everything the app draws is a stub but the panels under test, which are the real made-up ones.
const mountApp = () =>
    shallowMount(App, {
        global: { stubs: { RouterView: true, Transition: true, Suspense: true, KeepAlive: true, FirstPanel: false, SecondPanel: false, LatePanel: false } },
    });

/** What the app provides for the debug sidebar to open a tool with. */
const openTools = (wrapper: ReturnType<typeof mountApp>) => (wrapper.vm.$ as unknown as { provides: Record<string, unknown> }).provides.sceneDevToolsOpen as Record<string, boolean>;

enableAutoUnmount(afterEach);

describe("scene development tools in the app", () => {
    // The scene can be drawn, unless a test says otherwise: tools are offered only then.
    const usable = ref(true);
    beforeEach(() => {
        resetSceneDriver();
        usable.value = true;
        registerSceneDriver(driverThat(usable));
    });

    it("draws no panel while the scene cannot be drawn", async () => {
        usable.value = false;
        const first = panelOf("FirstPanel");
        registerSceneDevTool({ id: "first", label: "First", panel: first });

        const wrapper = mountApp();
        expect(wrapper.findComponent(first).exists()).toBe(false);

        usable.value = true;
        await nextTick();
        expect(wrapper.findComponent(first).exists()).toBe(true);
    });

    it("draws no panel when none is registered", () => {
        const wrapper = mountApp();

        expect(wrapper.find("#wrapper").exists()).toBe(true);
        expect(openTools(wrapper)).toEqual({});
    });

    it("draws each registered tool's panel, closed", () => {
        const first = panelOf("FirstPanel");
        const second = panelOf("SecondPanel");
        registerSceneDevTool({ id: "first", label: "First", panel: first });
        registerSceneDevTool({ id: "second", label: "Second", panel: second });

        const wrapper = mountApp();

        expect(wrapper.findComponent(first).props("modelValue")).toBe(false);
        expect(wrapper.findComponent(second).props("modelValue")).toBe(false);
    });

    it("opens the one the sidebar asks for, and closes it when the panel says so", async () => {
        const first = panelOf("FirstPanel");
        const second = panelOf("SecondPanel");
        registerSceneDevTool({ id: "first", label: "First", panel: first });
        registerSceneDevTool({ id: "second", label: "Second", panel: second });
        const wrapper = mountApp();

        openTools(wrapper).second = true;
        await nextTick();

        expect(wrapper.findComponent(first).props("modelValue")).toBe(false);
        expect(wrapper.findComponent(second).props("modelValue")).toBe(true);

        wrapper.findComponent(second).vm.$emit("update:modelValue", false);
        await nextTick();

        expect(openTools(wrapper).second).toBe(false);
        expect(wrapper.findComponent(second).props("modelValue")).toBe(false);
    });

    it("draws a tool that is registered after the app is up", async () => {
        const late = panelOf("LatePanel");
        const wrapper = mountApp();
        expect(wrapper.findComponent(late).exists()).toBe(false);

        registerSceneDevTool({ id: "late", label: "Late", panel: late });
        await nextTick();

        expect(wrapper.findComponent(late).exists()).toBe(true);
    });
});
