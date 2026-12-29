// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { reactive, readonly } from "vue";
import type { TranslationKey } from "@renderer/i18n";
import type { LinkCandidates } from "@shared/auth";

// Where linking a BAR account to the Steam one has got to, once the player has chosen to.
export type LinkFlow =
    | { step: "idle" }
    | { step: "signingIn" }
    | { step: "confirm"; candidates: LinkCandidates }
    | { step: "linking" }
    | { step: "done" }
    | { step: "failed"; message: TranslationKey };

const state = reactive<{ flow: LinkFlow }>({ flow: { step: "idle" } });

export const accountLinkStore = readonly(state);

export const accountLinkActions = {
    set(flow: LinkFlow) {
        state.flow = flow;
    },
};
