// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { legalApi } from "@renderer/api/legal";
import type { TranslationKey } from "@renderer/i18n";
import { fromMain } from "@renderer/logic/from-main";
import { legalActions, legalStore } from "@renderer/store/legal.store";
import type { IpcResult } from "@shared/ipc-result";
import { isAccepted, LEGAL_DOCUMENTS, type LegalDocument, type LegalFailure } from "@shared/legal";

const failureKeys: Record<LegalFailure, TranslationKey> = {
    load_failed: "lobby.logic.legal.failures.loadFailed",
    invalid_document: "lobby.logic.legal.failures.invalidDocument",
    save_failed: "lobby.logic.legal.failures.saveFailed",
};

export class OnlineDocumentsDeclinedError extends Error {
    constructor() {
        super("The documents needed to go online weren't accepted");
        this.name = "OnlineDocumentsDeclinedError";
    }
}

// Gives what to tell the player when it fails.
async function update(call: () => Promise<IpcResult<LegalDocument[]>>, fallback: LegalFailure): Promise<TranslationKey | undefined> {
    const result = await fromMain(call, failureKeys, fallback);
    if ("reason" in result) {
        return failureKeys[result.reason];
    }
    legalActions.loaded(result.data);

    return undefined;
}

const load = () => update(() => legalApi.getDocuments(), "load_failed");

// A failure is the wizard's to show, so it doesn't stop the app from starting.
export async function initLegalLogic() {
    await load();
}

const unaccepted = () => (legalStore.documents ?? []).filter((document) => !isAccepted(document));

const allAccepted = () => legalStore.documents !== undefined && unaccepted().length === 0;

// One put off isn't asked for again at startup until it has a new version.
const toAskAtStartup = () => unaccepted().filter(({ id, version, postponedVersion }) => LEGAL_DOCUMENTS[id].requiredFor === "client" || postponedVersion !== version);

const postpone = ({ id, version }: LegalDocument) => update(() => legalApi.postpone(id, version), "save_failed");

async function accept({ id, version }: LegalDocument, locale: string) {
    const failure = await update(() => legalApi.accept(id, version, locale), "save_failed");
    if (allAccepted()) {
        answerForOnline(true);
    }

    return failure;
}

let asking: { promise: Promise<void>; settle: (accepted: boolean) => void } | undefined;

/**
 * Resolves once every document is accepted, asking the player for any that isn't, and rejects with
 * OnlineDocumentsDeclinedError if they won't. Nothing can be asked before the UI is mounted, so a caller running
 * earlier checks allAccepted instead.
 */
function confirmForOnline(): Promise<void> {
    if (allAccepted()) {
        return Promise.resolve();
    }
    if (!asking) {
        let settle!: (accepted: boolean) => void;
        const promise = new Promise<void>((resolve, reject) => {
            settle = (accepted) => (accepted ? resolve() : reject(new OnlineDocumentsDeclinedError()));
        });
        asking = { promise, settle };
        legalActions.setAskingForOnline(true);
    }

    return asking.promise;
}

function answerForOnline(accepted: boolean) {
    const answered = asking;
    asking = undefined;
    legalActions.setAskingForOnline(false);
    answered?.settle(accepted);
}

export const legalLogic = { load, unaccepted, allAccepted, toAskAtStartup, accept, postpone, confirmForOnline, declineForOnline: () => answerForOnline(false) };
