// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { reactive, readonly } from "vue";

const state: {
    isInitialized: boolean;
    highlightedReplays: Set<string>;
} = reactive({
    isInitialized: false,
    highlightedReplays: new Set(),
});

export const replaysStore = readonly(state);

export const replaysActions = {
    initialized() {
        state.isInitialized = true;
    },
    setHighlighted(fileNames: string[]) {
        state.highlightedReplays = new Set(fileNames);
    },
    acknowledge(fileName: string) {
        if (!state.highlightedReplays.has(fileName)) return;
        const next = new Set(state.highlightedReplays);
        next.delete(fileName);
        state.highlightedReplays = next;
    },
};
