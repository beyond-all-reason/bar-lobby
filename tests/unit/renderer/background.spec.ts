// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The background: a still picture, or the canvas of the scene's driver when there is one and it is ready. The driver
// here is made up, so nothing in this depends on any real one being in the build.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import { enableAutoUnmount, mount } from "@vue/test-utils";

// The real branding logic over an install with no pack.
vi.mock("@renderer/store/infos.store", () => ({ infosStore: { branding: undefined } }));
vi.mock("@renderer/logic/theme", () => ({ themeLogic: { setEnabled: () => undefined } }));
vi.mock("@renderer/assets/assetFiles", () => ({ backgroundImages: { a: "a.jpg", b: "b.jpg" }, introVideos: {} }));
vi.mock("@renderer/assets/images/BARLogoFull.png?url", () => ({ default: "logo.png" }));
vi.mock("@renderer/assets/images/logo.svg?url", () => ({ default: "mark.svg" }));

import Background from "@renderer/components/misc/Background.vue";
import { currentBackground } from "@renderer/logic/background";
import { resetScene } from "@renderer/logic/scene";
import { registerSceneDriver, resetSceneDriver } from "@renderer/logic/scene-driver";
import type { SceneDriver, SceneReport } from "@renderer/logic/scene-driver";

/** A driver whose canvas is a bare element that counts how many times it has been made. */
function fakeDriver() {
    const made = ref(0);
    const usable = ref(true);
    const ready = ref(true);
    const canvasKey = ref<string | undefined>("one");
    const canvas = defineComponent({
        name: "FakeCanvas",
        props: { blur: Boolean },
        emits: ["ready"],
        setup() {
            made.value++;
            return () => h("canvas");
        },
    });
    const driver: SceneDriver = {
        usable,
        ready,
        report: ref<SceneReport>({ to: null, phase: "arrived", approach: 1, travelling: false }),
        show: () => undefined,
        skip: () => undefined,
        sameBody: () => false,
        canvas,
        canvasKey,
    };

    return { driver, canvas, made, usable, ready, canvasKey };
}

// A background left mounted would take up the next test's driver too.
enableAutoUnmount(afterEach);

describe("Background", () => {
    beforeEach(async () => {
        resetSceneDriver();
        resetScene();
        await nextTick();
        currentBackground.value = "a.jpg";
    });

    it("draws the picture when there is no driver", () => {
        const wrapper = mount(Background);

        expect(wrapper.find(".background__image").attributes("style")).toContain("a.jpg");
        expect(wrapper.find(".background__scene").exists()).toBe(false);
        expect(wrapper.find(".background__cover").exists()).toBe(false);
        expect(wrapper.find(".background__overlay").classes()).not.toContain("background__overlay--scene");
    });

    it("draws the driver's canvas in place of the picture, and hands it the blur", async () => {
        const fake = fakeDriver();
        registerSceneDriver(fake.driver);
        const wrapper = mount(Background, { props: { blur: true } });

        const canvas = wrapper.findComponent(fake.canvas);
        expect(canvas.exists()).toBe(true);
        expect(canvas.element.tagName).toBe("CANVAS");
        expect(canvas.classes()).toContain("background__scene");
        expect(canvas.props("blur")).toBe(true);
        expect(wrapper.find(".background__image").exists()).toBe(false);
        expect(wrapper.find(".background__overlay").classes()).toEqual(expect.arrayContaining(["active", "background__overlay--scene"]));

        await wrapper.setProps({ blur: false });
        expect(canvas.props("blur")).toBe(false);
    });

    it("keeps the canvas covered until it says it has drawn", async () => {
        const fake = fakeDriver();
        registerSceneDriver(fake.driver);
        const wrapper = mount(Background);
        expect(wrapper.find(".background__cover").classes()).not.toContain("lifted");

        wrapper.findComponent(fake.canvas).vm.$emit("ready");
        await nextTick();

        expect(wrapper.find(".background__cover").classes()).toContain("lifted");
    });

    it("lifts the cover anyway when the canvas takes too long to say so", async () => {
        vi.useFakeTimers();
        try {
            const fake = fakeDriver();
            registerSceneDriver(fake.driver);
            const wrapper = mount(Background);

            vi.advanceTimersByTime(14000);
            await nextTick();
            expect(wrapper.find(".background__cover").classes()).not.toContain("lifted");

            vi.advanceTimersByTime(2000);
            await nextTick();
            expect(wrapper.find(".background__cover").classes()).toContain("lifted");
        } finally {
            vi.useRealTimers();
        }
    });

    it("keeps the picture up until the driver is ready", async () => {
        const fake = fakeDriver();
        fake.ready.value = false;
        registerSceneDriver(fake.driver);
        const wrapper = mount(Background);

        expect(wrapper.find(".background__image").exists()).toBe(true);
        expect(wrapper.findComponent(fake.canvas).exists()).toBe(false);

        fake.ready.value = true;
        await nextTick();

        expect(wrapper.findComponent(fake.canvas).exists()).toBe(true);
    });

    it("makes the canvas anew, covered again, when its key changes", async () => {
        const fake = fakeDriver();
        registerSceneDriver(fake.driver);
        const wrapper = mount(Background);
        wrapper.findComponent(fake.canvas).vm.$emit("ready");
        await nextTick();
        expect(fake.made.value).toBe(1);

        fake.canvasKey.value = "two";
        await nextTick();

        expect(fake.made.value).toBe(2);
        expect(wrapper.find(".background__cover").classes()).not.toContain("lifted");
    });

    it("goes back to the picture when the driver says it has failed", async () => {
        const fake = fakeDriver();
        registerSceneDriver(fake.driver);
        const wrapper = mount(Background);
        expect(wrapper.findComponent(fake.canvas).exists()).toBe(true);

        fake.usable.value = false;
        await nextTick();

        expect(wrapper.findComponent(fake.canvas).exists()).toBe(false);
        expect(wrapper.find(".background__image").attributes("style")).toContain("a.jpg");
        expect(wrapper.find(".background__overlay").classes()).not.toContain("background__overlay--scene");
    });
});
