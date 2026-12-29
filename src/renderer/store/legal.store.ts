// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { reactive, readonly } from "vue";
import type { LegalDocument } from "@shared/legal";

const state = reactive({
    documents: undefined,
    askingForOnline: false,
} as {
    // Undefined until main has given them, which counts as none being accepted.
    documents: LegalDocument[] | undefined;
    // Going online is waiting for the player to accept what is left.
    askingForOnline: boolean;
});

export const legalStore = readonly(state);

export const legalActions = {
    loaded(documents: LegalDocument[]) {
        state.documents = documents;
    },
    setAskingForOnline(asking: boolean) {
        state.askingForOnline = asking;
    },
};
