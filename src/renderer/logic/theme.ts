// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { readonly, ref } from "vue";
import { infosStore } from "@renderer/store/infos.store";

// The install's theme sets its tokens on the document root, over the stylesheet's own values; taking
// them off again restores those. See @shared/branding-theme.

const enabled = ref(false);
const applied = new Set<string>();
const reported = new Set<string>();

function theme(): Readonly<Record<string, string>> | undefined {
    return infosStore.branding?.theme;
}

function hasTheme(): boolean {
    return theme() !== undefined;
}

function remove() {
    const style = document.documentElement.style;
    for (const name of applied) style.removeProperty(name);
    applied.clear();
}

function apply() {
    remove();
    const tokens = theme() ?? {};
    // A name the stylesheet does not define is still set, and said once, so a stale theme is noticed.
    const defaults = getComputedStyle(document.documentElement);
    for (const name of Object.keys(tokens)) {
        if (!defaults.getPropertyValue(name).trim() && !reported.has(name)) {
            reported.add(name);
            console.warn(`Theme token ${name} is not defined by the stylesheet`);
        }
    }
    const style = document.documentElement.style;
    for (const [name, value] of Object.entries(tokens)) {
        style.setProperty(name, value);
        applied.add(name);
    }
}

function setEnabled(on: boolean) {
    enabled.value = on && hasTheme();
    if (enabled.value) apply();
    else remove();
}

// On whenever the install has a theme.
function init() {
    setEnabled(hasTheme());
}

export const themeLogic = {
    enabled: readonly(enabled),
    hasTheme,
    init,
    setEnabled,
    toggle: () => setEnabled(!enabled.value),
};
