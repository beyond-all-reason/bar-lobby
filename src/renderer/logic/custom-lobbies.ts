// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { CustomLobbiesPreferences } from "@main/services/custom-lobbies.service";
import { customLobbiesApi } from "@renderer/api/custom-lobbies";
import { removeDisabledFilters } from "@renderer/logic/lobby-list/filters";
import { configStore } from "@renderer/store/config.store";
import { customLobbiesActions, customLobbiesStore } from "@renderer/store/custom-lobbies.store";
import { settingsStore } from "@renderer/store/settings.store";
import { resolveLobbyServer } from "@shared/lobby-server";
import { toRaw, watch } from "vue";

export function reconcileTagsServer(preferences: Pick<CustomLobbiesPreferences, "query" | "tagsServer">, server: string) {
    if (preferences.tagsServer === server) return;
    delete preferences.query.filters.tags;
    preferences.tagsServer = server;
}

// Requires the config and settings stores to be initialized.
export async function initCustomLobbiesLogic() {
    if (customLobbiesStore.isInitialized) {
        console.warn("Custom lobbies store is already initialized, skipping initialization.");
        return;
    }

    customLobbiesActions.loaded(await customLobbiesApi.get());

    watch(
        customLobbiesStore,
        () => {
            const { query, tagsServer, autoRefresh } = toRaw(customLobbiesStore);
            // customLobbiesApi.update logs the IPC failure; avoid an unhandled rejection inside the watcher.
            void customLobbiesApi.update({ query, tagsServer, autoRefresh }).catch(() => {});
        },
        { deep: true }
    );

    // Here rather than on the page so it applies even if the page is never opened.
    watch(
        () => resolveLobbyServer(settingsStore.useDefaultServer, settingsStore.lobbyServerOverride, configStore.defaultServers ?? []),
        (server) => reconcileTagsServer(customLobbiesStore, server),
        { immediate: true }
    );
    watch(
        () => settingsStore.devMode,
        (devMode) => removeDisabledFilters(customLobbiesStore.query.filters, devMode),
        { immediate: true }
    );

    customLobbiesActions.initialized();
}
