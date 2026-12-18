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

    return "data" in result ? result.data : { supported: false, linked: false };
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

export const accountLinkLogic = { getStatus, start, confirm, close };
