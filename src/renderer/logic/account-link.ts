// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { accountLinkApi } from "@renderer/api/auth";
import type { TranslationKey } from "@renderer/i18n";
import { connectionLogic } from "@renderer/logic/connection";
import { fromMain } from "@renderer/logic/from-main";
import { accountLinkActions, accountLinkStore } from "@renderer/store/account-link.store";
import { connectionStore } from "@renderer/store/connection.store";
import type { LinkErrorCode, LinkStatus } from "@shared/auth";

const failureKeys: Record<LinkErrorCode, TranslationKey> = {
    "not-supported": "lobby.components.accountLink.notSupported",
    "same-account": "lobby.components.accountLink.sameAccount",
    "invalid-link-token": "lobby.components.accountLink.invalidLinkToken",
    "already-linked": "lobby.components.accountLink.alreadyLinked",
    refused: "lobby.components.accountLink.refused",
    unavailable: "lobby.components.accountLink.unavailable",
    cancelled: "lobby.components.accountLink.cancelled",
    error: "lobby.components.accountLink.error",
};

async function getStatus(): Promise<LinkStatus> {
    const result = await fromMain(() => accountLinkApi.getStatus(), failureKeys, "error");

    return "data" in result ? result.data : { supported: false, linked: false, offered: false };
}

let currentAttempt = 0;

// Signs in to the BAR account in the browser, then asks the player to confirm the two accounts.
async function start() {
    const attempt = ++currentAttempt;
    accountLinkActions.set({ step: "signingIn" });
    const result = await fromMain(() => accountLinkApi.begin(), failureKeys, "error");
    // Closed while the browser was open, which cancelled it. The player may have started another since.
    if (attempt !== currentAttempt) return;
    if ("reason" in result) {
        accountLinkActions.set({ step: "failed", message: failureKeys[result.reason] });
        return;
    }
    accountLinkActions.set({ step: "confirm", candidates: result.data });
}

async function confirm() {
    if (accountLinkStore.flow.step === "linking") return;
    const wasOnline = connectionStore.wantsConnection;
    accountLinkActions.set({ step: "linking" });
    const result = await fromMain(() => accountLinkApi.confirm(), failureKeys, "error");
    if ("reason" in result) {
        accountLinkActions.set({ step: "failed", message: failureKeys[result.reason] });
        return;
    }
    accountLinkActions.set({ step: "done" });
    try {
        await connectionLogic.reconnectAfterLink(wasOnline);
    } catch (error) {
        // The link is done either way; going online again is what the status menu is for.
        console.warn("Could not go online again after linking", error);
    }
}

function close() {
    const { step } = accountLinkStore.flow;
    // Linking can't be called back once sent, so its outcome still shows.
    if (step === "linking") return;
    currentAttempt++;
    if (step === "signingIn" || step === "confirm") void accountLinkApi.cancel().catch(() => undefined);
    accountLinkActions.set({ step: "idle" });
}

/**
 * Signs in through Steam, which creates the account when there isn't one, and says whether to offer linking a BAR
 * account to it. Not when that was answered before, and not when the player can't sign in or the server can't link:
 * the settings offer it later.
 */
async function signInAndCheckOffer(): Promise<boolean> {
    try {
        if (!connectionStore.isAuthenticated) await connectionLogic.login(false);
    } catch (error) {
        console.warn("Could not sign in through Steam during setup, continuing without", error);

        return false;
    }
    const { supported, linked, offered } = await getStatus();

    return supported && !linked && !offered;
}

// The settings still offer linking.
function dismissOffer() {
    void accountLinkApi.dismissPrompt().catch(() => undefined);
}

export const accountLinkLogic = { getStatus, start, confirm, close, signInAndCheckOffer, dismissOffer };
