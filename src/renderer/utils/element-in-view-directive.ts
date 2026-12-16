// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { Directive, DirectiveBinding } from "vue";

type ObserveeConfig = {
    element: HTMLElement;
    out: boolean;
    once: boolean;
    callback: (element: HTMLElement) => void;
    hasIntersected: boolean;
};

const observees: Map<HTMLElement, ObserveeConfig> = new Map();

// A once binding fires at most once per element, even if the element is reused with a new binding value.
const firedOnce: WeakSet<HTMLElement> = new WeakSet();

const intersectionObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
        const config = observees.get(entry.target as HTMLElement);
        if (!config) {
            continue;
        }

        // The observer reports every element once on observe, so an element that starts off-screen
        // has not left view until it has been in view.
        const leftView = !entry.isIntersecting && config.hasIntersected;
        if (entry.isIntersecting) {
            config.hasIntersected = true;
        }

        if ((!config.out && entry.isIntersecting) || (config.out && leftView)) {
            config.callback(config.element);

            if (config.once) {
                firedOnce.add(config.element);
                unmounted(config.element);
            }
        }
    }
});

function mounted(el: HTMLElement, binding: DirectiveBinding) {
    setObservee(el, binding);
    intersectionObserver.observe(el);
}

function unmounted(el: HTMLElement) {
    intersectionObserver.unobserve(el);
    observees.delete(el);
}

function updated(el: HTMLElement, binding: DirectiveBinding) {
    if (firedOnce.has(el)) {
        return;
    }
    setObservee(el, binding);
}

function setObservee(el: HTMLElement, binding: DirectiveBinding) {
    observees.set(el, {
        element: el,
        callback: binding.value,
        once: !!binding.modifiers.once,
        out: !!binding.modifiers.out,
        hasIntersected: observees.get(el)?.hasIntersected ?? false,
    });
}

export const elementInViewDirective: Directive = { mounted, unmounted, updated };
