// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { ipcCall } from "@renderer/api/ipc-call";
import type { LegalDocumentId } from "@shared/legal";

export const legalApi = {
    getDocuments: () => ipcCall("legal:getDocuments", () => window.legal.getDocuments()),
    // Each returns every document as main kept it.
    accept: (id: LegalDocumentId, version: string, locale: string) => ipcCall("legal:accept", () => window.legal.accept(id, version, locale)),
    postpone: (id: LegalDocumentId, version: string) => ipcCall("legal:postpone", () => window.legal.postpone(id, version)),
};
