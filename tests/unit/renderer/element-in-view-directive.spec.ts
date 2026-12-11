// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from "vitest";
import type { DirectiveBinding, ObjectDirective } from "vue";

let observerCallback: IntersectionObserverCallback | undefined;
const observe = vi.fn();
const unobserve = vi.fn();

class MockIntersectionObserver {
    constructor(callback: IntersectionObserverCallback) {
        observerCallback = callback;
    }

    observe = observe;
    unobserve = unobserve;
    disconnect = vi.fn();
}

vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

const { elementInViewDirective } = await import("@renderer/utils/element-in-view-directive");
const directive = elementInViewDirective as ObjectDirective<HTMLElement>;

function binding(callback: (el: HTMLElement) => void, modifiers: Record<string, boolean> = {}): DirectiveBinding {
    return {
        value: callback,
        modifiers,
    } as unknown as DirectiveBinding;
}

function trigger(entries: Array<{ target: Element; isIntersecting: boolean }>) {
    observerCallback?.(entries as IntersectionObserverEntry[], {} as IntersectionObserver);
}

describe("elementInViewDirective", () => {
    const mountedElements: HTMLElement[] = [];

    function mountEl(callback: (el: HTMLElement) => void, modifiers: Record<string, boolean> = {}) {
        const el = document.createElement("div");
        mountedElements.push(el);
        directive.mounted?.(el, binding(callback, modifiers), null as never, null as never);
        return el;
    }

    afterEach(() => {
        for (const el of mountedElements.splice(0)) {
            directive.unmounted?.(
                el,
                binding(() => {}),
                null as never,
                null as never
            );
        }
        observe.mockClear();
        unobserve.mockClear();
    });

    it("only invokes the callback for the intersecting target element", () => {
        const onVisibleA = vi.fn();
        const onVisibleB = vi.fn();
        const elA = mountEl(onVisibleA);
        mountEl(onVisibleB);

        trigger([{ target: elA, isIntersecting: true }]);

        expect(onVisibleA).toHaveBeenCalledTimes(1);
        expect(onVisibleA).toHaveBeenCalledWith(elA);
        expect(onVisibleB).not.toHaveBeenCalled();
    });

    it("unobserves only the target element when the once modifier is set", () => {
        const onOnceA = vi.fn();
        const onOnceB = vi.fn();
        const elA = mountEl(onOnceA, { once: true });
        const elB = mountEl(onOnceB, { once: true });

        trigger([{ target: elA, isIntersecting: true }]);
        trigger([{ target: elA, isIntersecting: true }]);

        expect(onOnceA).toHaveBeenCalledTimes(1);
        expect(unobserve).toHaveBeenCalledTimes(1);
        expect(unobserve).toHaveBeenCalledWith(elA);
        expect(onOnceB).not.toHaveBeenCalled();

        trigger([{ target: elB, isIntersecting: true }]);
        expect(onOnceB).toHaveBeenCalledTimes(1);
        expect(unobserve).toHaveBeenCalledWith(elB);
    });

    it("invokes out-modifier callbacks only when their own target leaves view", () => {
        const onOutA = vi.fn();
        const onInB = vi.fn();
        const elA = mountEl(onOutA, { out: true });
        const elB = mountEl(onInB);

        trigger([
            { target: elA, isIntersecting: false },
            { target: elB, isIntersecting: false },
        ]);

        expect(onOutA).toHaveBeenCalledTimes(1);
        expect(onOutA).toHaveBeenCalledWith(elA);
        expect(onInB).not.toHaveBeenCalled();
    });
});
