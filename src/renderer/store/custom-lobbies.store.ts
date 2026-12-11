// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { CustomLobbiesPreferences } from "@main/services/custom-lobbies.service";
import { reactive } from "vue";

export const customLobbiesStore = reactive({
    isInitialized: false,
} as {
    isInitialized: boolean;
} & CustomLobbiesPreferences);

export const customLobbiesActions = {
    loaded(preferences: CustomLobbiesPreferences) {
        Object.assign(customLobbiesStore, preferences);
    },
    initialized() {
        customLobbiesStore.isInitialized = true;
    },
};
