// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { settingsLogic } from "@renderer/logic/settings";
import { settingsStore } from "@renderer/store/settings.store";

export function isFavoriteMap(springName: string) {
    return settingsStore.favoriteMaps?.includes(springName) ?? false;
}

export function toggleFavoriteMap(springName: string) {
    const favorites = settingsStore.favoriteMaps ?? [];
    settingsLogic.update({ favoriteMaps: favorites.includes(springName) ? favorites.filter((name) => name !== springName) : [...favorites, springName] });
}
