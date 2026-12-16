// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Why the client isn't signed in. The Steam reasons: Steam can't give a ticket (not running, offline), the
// server has Steam sign-in turned off, the server refused the ticket, the Steam account is banned or doesn't own
// the game, or the server can't reach Steam. The Steam edition then stays offline.
export type AuthLossReason = "signed-out" | "expired" | "error" | "steam-unavailable" | "steam-disabled" | "steam-rejected" | "steam-banned" | "steam-not-owned" | "steam-api-unavailable";

export interface AuthState {
    authenticated: boolean;
    reason?: AuthLossReason;
}

/**
 * Something the renderer does after signing in and before going online, in the order given. The list is nearly
 * empty for now. It is where policy steps go once the server decides on them, before or after the account is
 * created. `noop` only shows the runner works: dev mode adds it to every Steam sign-in.
 *
 * A step can't wait for the player. The automatic sign-in at startup runs before there is a UI to answer in, and
 * the UI waits for it.
 */
export type BeforeOnlineStep = { kind: "noop" };

export interface SignInResult {
    steps: BeforeOnlineStep[];
}

/**
 * Why linking a BAR account to the Steam one didn't happen. `same-account`: they are one account already.
 * `invalid-link-token`: the BAR sign-in expired or was refused, so sign in again. `already-linked`: the BAR account
 * belongs to another Steam account. `refused`: the server's policy, with no detail. `cancelled`: the player
 * stopped the browser sign-in.
 */
export type LinkErrorCode = "not-supported" | "same-account" | "invalid-link-token" | "already-linked" | "refused" | "unavailable" | "cancelled" | "error";

// The two accounts, for the player to confirm. Names can match, so the UI labels which is which.
export interface LinkCandidates {
    steamName: string;
    barName?: string;
}

export interface LinkStatus {
    supported: boolean;
    linked: boolean;
    // The one-time offer to link has been answered.
    offered: boolean;
}
