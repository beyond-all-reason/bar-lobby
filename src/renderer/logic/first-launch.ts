// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { legalLogic } from "@renderer/logic/legal";
import { installedEngineVersions } from "@renderer/store/engine.store";
import { infosStore } from "@renderer/store/infos.store";
import { legalStore } from "@renderer/store/legal.store";
import { settingsStore } from "@renderer/store/settings.store";
import type { LegalDocumentId } from "@shared/legal";

// `linkAccount` signs a Steam player in and may offer to link a BAR account. `documentsFailed` stands where the documents would be when they couldn't be loaded.
export type FirstLaunchStep = { kind: "preferences" } | { kind: "document"; id: LegalDocumentId } | { kind: "documentsFailed" } | { kind: "linkAccount" } | { kind: "gameFolder" };

function documentSteps(): FirstLaunchStep[] {
    if (legalStore.documents === undefined) {
        return [{ kind: "documentsFailed" }];
    }

    const documents = legalLogic.toAskAtStartup().map(({ id }) => ({ kind: "document" as const, id }));

    // Signing in creates the account, so it comes after accepting what that needs.
    return documents.length > 0 && infosStore.features.steamApi ? [...documents, { kind: "linkAccount" }] : documents;
}

// What this player still has to be asked, so nothing at all on most launches.
function steps(): FirstLaunchStep[] {
    const needsGameFolder = installedEngineVersions.value.length === 0 && infosStore.features.changeAssetsPath;

    return [...(settingsStore.language ? [] : [{ kind: "preferences" as const }]), ...documentSteps(), ...(needsGameFolder ? [{ kind: "gameFolder" as const }] : [])];
}

export const firstLaunchLogic = { steps, documentSteps };
