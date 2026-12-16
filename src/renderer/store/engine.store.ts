// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT
import { configStore } from "@renderer/store/config.store";
import { EngineVersion } from "@main/content/engine/engine-version";
import { notificationsApi } from "@renderer/api/notifications";
import { onContentSettled } from "@renderer/store/contents.store";
import { isEditionRefusal } from "@shared/edition";
import { insufficientSpaceOf } from "@shared/disk-space";
import { infosStore } from "@renderer/store/infos.store";
import { computed, reactive } from "vue";

export const enginesStore: {
    isInitialized: boolean;
    availableEngineVersions: EngineVersion[];
    selectedEngineVersion?: EngineVersion;
} = reactive({
    isInitialized: false,
    availableEngineVersions: [],
    selectedEngineVersion: undefined,
});

export const installedEngineVersions = computed(() => enginesStore.availableEngineVersions.filter((e) => e.installed));

// The default is a version picked to work with the default game version rather than the newest one
// published, so it stays the preferred choice whenever it is installed.
// The install's own default wins over the remote config's, which may name an engine the install doesn't have.
export const defaultEngineVersion = computed(() => infosStore.installDefaults?.engine ?? configStore.defaultEngineVersion);

export const defaultEngineInstalled = computed(() => enginesStore.availableEngineVersions.some((e) => e.id === defaultEngineVersion.value && e.installed));

let requestedEngineVersion: string | undefined;

function reselectEngineVersion() {
    const installed = (id?: string) => installedEngineVersions.value.find((e) => e.id === id);

    enginesStore.selectedEngineVersion =
        installed(requestedEngineVersion) ??
        installed(defaultEngineVersion.value) ??
        installedEngineVersions.value[0] ??
        enginesStore.availableEngineVersions.find((e) => e.id === defaultEngineVersion.value);
}

export function selectEngineVersion(version?: EngineVersion) {
    requestedEngineVersion = version?.id;
    reselectEngineVersion();
}

export async function refreshEnginesStore() {
    enginesStore.availableEngineVersions = await window.engine.listAvailableVersions();
    reselectEngineVersion();
}

export async function downloadEngine(engineString: string) {
    await window.engine
        .downloadEngine(engineString)
        .then(refreshEnginesStore)
        .catch((error) => {
            console.error("Failed to download engine:", engineString, error);
            if (!isEditionRefusal(error) && !insufficientSpaceOf(error)) {
                notificationsApi.alert({ text: "Engine download failed.", severity: "error" });
            }
        });
}

export async function initEnginesStore() {
    if (enginesStore.isInitialized) {
        console.warn("Engines store is already initialized. Skipping initialization.");
        return;
    }
    onContentSettled(async (refs) => {
        if (refs.some((ref) => ref.type === "engine")) {
            await refreshEnginesStore();
        }
    });

    await refreshEnginesStore();
    if (!defaultEngineInstalled.value) {
        console.warn(`Default engine version ${defaultEngineVersion.value} is not installed — engine download required.`);
    }

    enginesStore.isInitialized = true;
}
