// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { Directive, DirectiveBinding } from "vue";

type ObserveeConfig = {
    element: HTMLElement;
    out: boolean;
    once: boolean;
    callback: (element: HTMLElement) => void;
};

const observees: Map<HTMLElement, ObserveeConfig> = new Map();

const intersectionObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
        const config = observees.get(entry.target as HTMLElement);
        if (!config) {
            continue;
        }

        if ((!config.out && entry.isIntersecting) || (config.out && !entry.isIntersecting)) {
            config.callback(config.element);

            if (config.once) {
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
    setObservee(el, binding);
}

function setObservee(el: HTMLElement, binding: DirectiveBinding) {
    observees.set(el, {
        element: el,
        callback: binding.value,
        once: binding.modifiers.once,
        out: binding.modifiers.out,
    });
}

export const elementInViewDirective: Directive = { mounted, unmounted, updated };
