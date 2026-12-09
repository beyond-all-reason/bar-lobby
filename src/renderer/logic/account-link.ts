// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { accountLinkApi } from "@renderer/api/auth";
import type { TranslationKey } from "@renderer/i18n";
import { connectionLogic } from "@renderer/logic/connection";
import { fromMain } from "@renderer/logic/from-main";
import { accountLinkActions, accountLinkStore } from "@renderer/store/account-link.store";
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

// Signs in to the BAR account in the browser, then asks the player to confirm the two accounts.
async function start() {
    accountLinkActions.set({ step: "signingIn" });
    const result = await fromMain(() => accountLinkApi.begin(), failureKeys, "error");
    // Closed while the browser was open: the player has moved on.
    if (accountLinkStore.flow.step !== "signingIn") {
        if ("data" in result) void accountLinkApi.cancel().catch(() => undefined);
        return;
    }
    if ("reason" in result) {
        accountLinkActions.set({ step: "failed", message: failureKeys[result.reason] });
        return;
    }
    accountLinkActions.set({ step: "confirm", candidates: result.data });
}

async function confirm() {
    accountLinkActions.set({ step: "linking" });
    const result = await fromMain(() => accountLinkApi.confirm(), failureKeys, "error");
    if ("reason" in result) {
        accountLinkActions.set({ step: "failed", message: failureKeys[result.reason] });
        return;
    }
    accountLinkActions.set({ step: "done" });
    try {
        await connectionLogic.reconnectAfterLink();
    } catch (error) {
        // The link is done either way; going online again is what the status menu is for.
        console.warn("Could not go online again after linking", error);
    }
}

function close() {
    const { step } = accountLinkStore.flow;
    if (step === "offer") return answer(false);
    // Linking can't be called back once sent, so its outcome still shows.
    if (step === "linking") return;
    if (step === "confirm") void accountLinkApi.cancel().catch(() => undefined);
    accountLinkActions.set({ step: "idle" });
}

let answerOffer: (() => void) | undefined;

/**
 * The one-time question after a Steam sign-in. It waits for an answer, so going online follows it, but not for the
 * link itself: that runs alongside, and goes online again when it's done.
 */
function offer(localName: string): Promise<void> {
    accountLinkActions.set({ step: "offer", localName });

    return new Promise((resolve) => {
        answerOffer = resolve;
    });
}

function answer(link: boolean) {
    // Either way the question isn't asked again; the settings still offer linking.
    void accountLinkApi.dismissPrompt().catch(() => undefined);
    const resolve = answerOffer;
    answerOffer = undefined;
    if (link) {
        void start();
    } else {
        accountLinkActions.set({ step: "idle" });
    }
    resolve?.();
}

export const accountLinkLogic = { getStatus, start, confirm, close, offer, answer };
