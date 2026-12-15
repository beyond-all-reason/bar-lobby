// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { EngineVersion } from "@main/content/engine/engine-version";
import { engineApi } from "@renderer/api/engine";
import { onContentSettled } from "@renderer/store/contents.store";
import { defaultEngineInstalled, defaultEngineVersion, enginesActions, enginesStore, installedEngineVersions } from "@renderer/store/engine.store";

let requestedEngineVersion: string | undefined;

function reselectEngineVersion() {
    const installed = (id?: string) => installedEngineVersions.value.find((e) => e.id === id);

    enginesActions.setSelectedVersion(
        installed(requestedEngineVersion) ??
            installed(defaultEngineVersion.value) ??
            installedEngineVersions.value[0] ??
            enginesStore.availableEngineVersions.find((e) => e.id === defaultEngineVersion.value)
    );
}

export function selectEngineVersion(version?: EngineVersion) {
    requestedEngineVersion = version?.id;
    reselectEngineVersion();
}

export async function refreshEngines() {
    enginesActions.setAvailableVersions(await engineApi.listAvailableVersions());
    reselectEngineVersion();
}

export async function initEnginesLogic() {
    if (enginesStore.isInitialized) {
        console.warn("Engines store is already initialized. Skipping initialization.");
        return;
    }

    onContentSettled(async (refs) => {
        if (refs.some((ref) => ref.type === "engine")) {
            await refreshEngines().catch(() => {
                // engineApi.listAvailableVersions already logs the IPC failure.
            });
        }
    });

    await refreshEngines();
    if (!defaultEngineInstalled.value) {
        console.warn(`Default engine version ${defaultEngineVersion.value} is not installed — engine download required.`);
    }

    enginesActions.initialized();
}
