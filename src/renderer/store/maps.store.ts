// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { reactive, readonly } from "vue";

const state: {
    isInitialized: boolean;
    availableMapNames: Set<string>;
} = reactive({
    isInitialized: false,
    availableMapNames: new Set(),
});

export const mapsStore = readonly(state);

export const mapsActions = {
    addAvailable(springName: string) {
        state.availableMapNames.add(springName);
    },
    deleteAvailable(springName: string) {
        state.availableMapNames.delete(springName);
    },
    setAvailable(names: Set<string>) {
        state.availableMapNames = names;
    },
    initialized() {
        state.isInitialized = true;
    },
};
