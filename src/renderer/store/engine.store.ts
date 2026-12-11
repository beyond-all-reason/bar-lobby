// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { EngineVersion } from "@main/content/engine/engine-version";
import { configStore } from "@renderer/store/config.store";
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

export const enginesActions = {
    setAvailableVersions(versions: EngineVersion[]) {
        enginesStore.availableEngineVersions = versions;
    },
    setSelectedVersion(version?: EngineVersion) {
        enginesStore.selectedEngineVersion = version;
    },
    initialized() {
        enginesStore.isInitialized = true;
    },
};
