// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { Config } from "@main/services/config.service";
import { reactive, readonly } from "vue";

const state = reactive({
    isInitialized: false,
} as {
    isInitialized: boolean;
} & Config);

// Config is static at runtime; expose a readonly view so the renderer cannot mutate it directly.
export const configStore = readonly(state);

export const configActions = {
    set(config: Config) {
        Object.assign(state, config);
        state.isInitialized = true;
    },
};
