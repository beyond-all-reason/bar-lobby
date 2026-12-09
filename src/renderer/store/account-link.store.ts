// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { reactive, readonly } from "vue";
import type { TranslationKey } from "@renderer/i18n";
import type { LinkCandidates } from "@shared/auth";

/**
 * Where linking a BAR account to the Steam one has got to. `offer` is the one-time question after a Steam sign-in;
 * the rest follow the player's choice to link, from there or from the settings.
 */
export type LinkFlow =
    | { step: "idle" }
    | { step: "offer"; localName: string }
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
