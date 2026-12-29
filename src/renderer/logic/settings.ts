// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { Settings } from "@main/services/settings.service";
import { mainWindowApi } from "@renderer/api/main-window";
import { settingsApi } from "@renderer/api/settings";
import type { TranslationKey } from "@renderer/i18n";
import { fromMain } from "@renderer/logic/from-main";
import { db } from "@renderer/store/db";
import { settingsStore, settingsActions } from "@renderer/store/settings.store";
import { toRaw, watch } from "vue";

export async function initSettingsLogic() {
    if (settingsStore.isInitialized) {
        console.warn("Settings store is already initialized, skipping initialization.");

        return;
    }

    settingsActions.loaded(await settingsApi.get());

    watch(
        settingsStore,
        () => {
            settingsApi.update(toRaw(settingsStore) as unknown as Settings);
        },
        { deep: true }
    );
    // After the watch, so what it fills in is saved.
    await seedFavoriteMaps();
    // Registration order is apply order, and a size arriving while the window is still
    // fullscreen or maximised is ignored, so those two come first.
    watch(
        () => settingsStore.fullscreen,
        () => {
            mainWindowApi.setFullscreen(settingsStore.fullscreen);
        }
    );
    watch(
        () => settingsStore.maximized,
        () => {
            mainWindowApi.setMaximized(settingsStore.maximized);
        }
    );
    watch(
        () => [settingsStore.windowWidth, settingsStore.windowHeight],
        () => {
            mainWindowApi.setSize(settingsStore.windowWidth, settingsStore.windowHeight);
        }
    );
    watch(
        () => settingsStore.uiScale,
        () => {
            mainWindowApi.setUiScale(settingsStore.uiScale);
        }
    );

    // The zoom shortcuts work the new scale out in main and leave the storing to here.
    mainWindowApi.onUiScaleNudged((uiScale) => settingsActions.changed({ uiScale }));

    // The window resizes itself when dragged or moved to a smaller display, so the setting
    // follows it rather than only driving it.
    mainWindowApi.onWindowStateChanged(settingsActions.windowStateChanged);

    settingsActions.initialized();
}

// Favorites were kept on the map database before profiles, so the first profile to load starts from those.
async function seedFavoriteMaps() {
    if (settingsStore.favoriteMaps !== undefined) {
        return;
    }
    try {
        const favorites = await db.maps.filter((map) => map.isFavorite === true).primaryKeys();
        settingsActions.changed({ favoriteMaps: favorites });
    } catch (err) {
        console.error("Could not read the favorite maps from the map database", err);
    }
}

function update(values: Partial<Settings>) {
    settingsActions.changed(values);
}

// Not watched like the other window settings, since main also reports the display it was dragged to.
function setDisplay(displayId: number) {
    settingsActions.changed({ displayId });

    return mainWindowApi.setDisplay(displayId);
}

const resetFailureKeys: Record<"reset_failed", TranslationKey> = {
    reset_failed: "lobby.navbar.settings.resetSettingsFailed",
};

async function reset(): Promise<TranslationKey | undefined> {
    const result = await fromMain(() => settingsApi.reset(), resetFailureKeys, "reset_failed");
    if ("reason" in result) {
        return resetFailureKeys[result.reason];
    }
    // The reset display is left out of what main sends, rather than sent as unset.
    settingsActions.changed({ displayId: undefined, ...result.data });

    return undefined;
}

export const settingsLogic = { update, setDisplay, reset };
