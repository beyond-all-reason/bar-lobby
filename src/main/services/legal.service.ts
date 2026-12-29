// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import path from "path";
import type { Static } from "@sinclair/typebox";
import { getProfileConfigPath } from "@main/config/app";
import { EDITION_FEATURES } from "@main/config/edition";
import { FileStore } from "@main/json/file-store";
import { legalSchema } from "@main/json/model/legal";
import { type LegalTexts, loadLegalTexts } from "@main/legal/legal-sources";
import { ipcMain } from "@main/typed-ipc";
import { logger } from "@main/utils/logger";
import { overIpc } from "@main/utils/over-ipc";
import { LEGAL_DOCUMENT_IDS, LEGAL_DOCUMENTS, type LegalDocument, type LegalDocumentId, type LegalFailure } from "@shared/legal";

const log = logger("legal.service.ts");

class LegalError extends Error {
    constructor(
        readonly reason: LegalFailure,
        message: string
    ) {
        super(message);
    }
}

type Acceptances = Static<typeof legalSchema>;

/**
 * What this profile accepted. A file of its own rather than a setting: a first Steam profile copies the local
 * one's settings, and an acceptance must not be copied to someone who never gave it. Never synced either, so a
 * new computer asks again.
 */
let store: FileStore<typeof legalSchema>;
let texts: LegalTexts | undefined;

async function init() {
    store = new FileStore<typeof legalSchema>(path.join(getProfileConfigPath(), "legal.json"), legalSchema);
    await store.init();
}

const isAskedFor = (id: LegalDocumentId) => id !== "eula" || EDITION_FEATURES.showEula;

// Loaded once, so the versions can't change under a player who is reading them.
async function getDocuments(): Promise<LegalDocument[]> {
    try {
        texts ??= await loadLegalTexts();
    } catch (err) {
        throw new LegalError("load_failed", err instanceof Error ? err.message : String(err));
    }
    const { accepted, postponed } = store.model as Acceptances;
    const loaded = texts;

    return LEGAL_DOCUMENT_IDS.filter(isAskedFor).map((id) => ({ id, ...loaded[id], acceptedVersion: accepted[id]?.version, postponedVersion: postponed[id] }));
}

async function checkCurrent(id: LegalDocumentId, version: string) {
    if (!(await getDocuments()).some((document) => document.id === id && document.version === version)) {
        throw new LegalError("invalid_document", `${id} ${version} isn't a document in use`);
    }
}

async function save(change: Partial<Acceptances>) {
    try {
        await store.update(change as Parameters<typeof store.update>[0]);
    } catch (err) {
        throw new LegalError("save_failed", err instanceof Error ? err.message : String(err));
    }
}

async function accept(id: LegalDocumentId, version: string, locale: string): Promise<LegalDocument[]> {
    await checkCurrent(id, version);
    await save({ accepted: { ...store.model.accepted, [id]: { version, locale, acceptedAt: new Date().toISOString() } } });
    log.info(`Accepted ${id} ${version}, shown in ${locale}`);

    return getDocuments();
}

async function postpone(id: LegalDocumentId, version: string): Promise<LegalDocument[]> {
    await checkCurrent(id, version);
    if (LEGAL_DOCUMENTS[id].requiredFor === "client") {
        throw new LegalError("invalid_document", `${id} can't be put off`);
    }
    await save({ postponed: { ...store.model.postponed, [id]: version } });
    log.info(`Put off ${id} ${version}`);

    return getDocuments();
}

const reasonOf = (err: unknown): LegalFailure => (err instanceof LegalError ? err.reason : "save_failed");

// Each answers with every document, so the renderer shows what main kept.
function registerIpcHandlers() {
    ipcMain.handle("legal:getDocuments", () => overIpc(getDocuments, reasonOf));
    ipcMain.handle("legal:accept", (_event, id, version, locale) => overIpc(() => accept(id, version, locale), reasonOf));
    ipcMain.handle("legal:postpone", (_event, id, version) => overIpc(() => postpone(id, version), reasonOf));
}

export const legalService = { init, registerIpcHandlers, getDocuments, accept, postpone };
