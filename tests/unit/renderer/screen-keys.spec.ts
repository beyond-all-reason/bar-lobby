// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The keys of a screen: taken only while the screen is the one on show, never from a field being typed in or from
// under a modal, and kept from whoever else listens once taken.

import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, KeepAlive, nextTick, ref } from "vue";
import { useModalStack } from "@renderer/composables/useModalStack";
import { useScreenKeys } from "@renderer/composables/useScreenKeys";

const pressed = vi.fn();
// What the keys give back: false leaves the key to others.
let taken = true;

const Screen = defineComponent({
    setup() {
        useScreenKeys({
            Space: () => pressed("Space"),
            B: () => pressed("B"),
            Escape: () => {
                pressed("Escape");
                return taken;
            },
        });
        return () => h("div", [h("input", { class: "field" }), h("input", { class: "tick", type: "checkbox" }), h("textarea"), h("button", { class: "button" })]);
    },
});

// A key going down, as the browser sends it: to what has the focus, from where it rises to the document.
function press(key: string, init: KeyboardEventInit = {}) {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    (document.activeElement ?? document.body).dispatchEvent(event);
    return event;
}

let mounted: ReturnType<typeof mount> | undefined;
// The client's own bindings listen on the window, after the document.
const onWindow = vi.fn();

beforeEach(() => {
    pressed.mockClear();
    onWindow.mockClear();
    taken = true;
    window.addEventListener("keydown", onWindow);
});

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.removeEventListener("keydown", onWindow);
});

const show = () => (mounted = mount(Screen, { attachTo: document.body }));

describe("a screen's keys", () => {
    it("act on Space, on a letter in either case, and on a named key", () => {
        show();

        press(" ", { code: "Space" });
        press("b", { code: "KeyB" });
        press("B", { code: "KeyB", shiftKey: true });
        press("Escape", { code: "Escape" });

        expect(pressed.mock.calls).toEqual([["Space"], ["B"], ["B"], ["Escape"]]);
    });

    it("take a letter by its place on a keyboard layout that has no Latin letters", () => {
        show();

        press("и", { code: "KeyB" });

        expect(pressed.mock.calls).toEqual([["B"]]);
    });

    it("leave alone a key the screen has no use for", () => {
        show();

        const event = press("x", { code: "KeyX" });

        expect(pressed).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);
        expect(onWindow).toHaveBeenCalledTimes(1);
    });

    it("keep a key they take from everyone else: it is not acted on twice", () => {
        show();

        const event = press("Escape");

        expect(event.defaultPrevented).toBe(true);
        expect(onWindow).not.toHaveBeenCalled();
    });

    it("pass on a key whose action says it was not taken", () => {
        show();
        taken = false;

        const event = press("Escape");

        expect(pressed).toHaveBeenCalledWith("Escape");
        expect(event.defaultPrevented).toBe(false);
        expect(onWindow).toHaveBeenCalledTimes(1);
    });

    it("do nothing while a text field has the focus, and act again once it has lost it", () => {
        const screen = show();

        for (const field of ["input.field", "textarea"]) {
            (screen.find(field).element as HTMLElement).focus();
            const event = press(" ", { code: "Space" });
            press("b", { code: "KeyB" });
            expect(event.defaultPrevented).toBe(false);
        }
        expect(pressed).not.toHaveBeenCalled();

        (document.activeElement as HTMLElement).blur();
        press("b", { code: "KeyB" });
        expect(pressed.mock.calls).toEqual([["B"]]);
    });

    it("act while a button or a checkbox has the focus, and keep Space from pressing it", () => {
        const screen = show();

        (screen.find(".button").element as HTMLElement).focus();
        const onButton = press(" ", { code: "Space" });
        (screen.find(".tick").element as HTMLElement).focus();
        press("b", { code: "KeyB" });

        expect(pressed.mock.calls).toEqual([["Space"], ["B"]]);
        expect(onButton.defaultPrevented).toBe(true);
    });

    it("do nothing while a key is held down and repeats, or with Ctrl, Alt or Meta", () => {
        show();

        press(" ", { code: "Space", repeat: true });
        press("b", { code: "KeyB", ctrlKey: true });
        press("b", { code: "KeyB", altKey: true });
        press("b", { code: "KeyB", metaKey: true });

        expect(pressed).not.toHaveBeenCalled();
    });

    it("do nothing under an open modal, and act again once it has closed", async () => {
        const open = ref(false);
        const Modal = defineComponent({
            setup() {
                useModalStack(open);
                return () => h("div");
            },
        });
        const modal = mount(Modal);
        show();

        open.value = true;
        await nextTick();
        const event = press("Escape");
        expect(pressed).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);

        open.value = false;
        await nextTick();
        press("Escape");
        expect(pressed.mock.calls).toEqual([["Escape"]]);
        modal.unmount();
    });

    it("go to the innermost part of a screen first, also one that came in later, and to the screen when the part leaves them", async () => {
        const part = ref(0);
        const open = ref(true);
        const acted: string[] = [];
        const Part = defineComponent({
            setup() {
                useScreenKeys({ Escape: () => open.value && void acted.push("part") });
                return () => h("i");
            },
        });
        const Whole = defineComponent({
            setup() {
                useScreenKeys({ Escape: () => void acted.push("screen") });
                return () => h("div", [h(Part, { key: part.value })]);
            },
        });
        mounted = mount(Whole, { attachTo: document.body });

        press("Escape");
        part.value += 1;
        await nextTick();
        press("Escape");
        expect(acted).toEqual(["part", "part"]);

        open.value = false;
        press("Escape");
        expect(acted).toEqual(["part", "part", "screen"]);
        expect(onWindow).not.toHaveBeenCalled();
    });

    it("do nothing once the screen is gone", () => {
        show().unmount();
        mounted = undefined;

        const event = press(" ", { code: "Space" });

        expect(pressed).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);
    });

    it("do nothing while the screen's view is kept alive off screen, and act again when it is back", async () => {
        const on = ref(true);
        const Other = defineComponent({ render: () => h("p") });
        mounted = mount(defineComponent({ setup: () => () => h(KeepAlive, null, { default: () => (on.value ? h(Screen) : h(Other)) }) }), { attachTo: document.body });
        press("b", { code: "KeyB" });
        expect(pressed).toHaveBeenCalledTimes(1);

        on.value = false;
        await nextTick();
        press("b", { code: "KeyB" });
        expect(pressed).toHaveBeenCalledTimes(1);

        on.value = true;
        await nextTick();
        press("b", { code: "KeyB" });
        expect(pressed).toHaveBeenCalledTimes(2);
    });
});
