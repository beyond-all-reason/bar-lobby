// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { ContentRef, ContentType } from "@main/content/content-ref";
import type { TranslationKey } from "@renderer/i18n";
import { infosStore } from "@renderer/store/infos.store";
import { mapsStore } from "@renderer/store/maps.store";
import { installedEngineVersions } from "@renderer/store/engine.store";
import { gameStore } from "@renderer/store/game.store";
import { canAcquireInEdition, EditionRefusal } from "@shared/edition";
import { computed, readonly, ref } from "vue";

// Whether the client shows official singleplayer content: campaigns, and the tutorial that is part of them. It
// follows the edition. A development switch turns it off, to see what an edition without that content shows while
// the content is still loaded.
const officialContentShown = ref(true);
const officialContent = computed(() => infosStore.features.officialContent && officialContentShown.value);

// Keyed on every code main can refuse with, so a new one does not compile until it has wording. Each
// message takes the refused names as {content} and is pluralised on how many there are.
const refusalMessageKeys: Record<EditionRefusal, TranslationKey> = {
    content_bundled_with_install: "lobby.logic.edition.refusals.contentBundledWithInstall",
    content_unavailable_in_edition: "lobby.logic.edition.refusals.contentUnavailableInEdition",
};

// Whether this client can fetch content of this type at all. Engines and games come with the install on
// an edition that does not download them, and maps may not be downloaded there either, so offering a
// download for one would only fail.
function canAcquire(type: ContentType) {
    return canAcquireInEdition(infosStore.features, type);
}

// An engine or game is missing and nothing in the client can supply it, so offering retries or a
// download would only send the player round in circles. Only the store that installed it can put it back.
// The install's own default engine or game counts as well, even when some other version is present.
function isInstallationIncomplete(installed: { engine: boolean; game: boolean }) {
    const missingDefaults = installDefaultRefs().filter(isUnavailable);
    for (const ref of missingDefaults) {
        console.warn(`${ref.type} ${ref.id} is the install's default but is not installed`);
    }

    return (!installed.engine && !canAcquire("engine")) || (!installed.game && !canAcquire("game")) || missingDefaults.length > 0;
}

function installDefaultRefs(): ContentRef[] {
    const { engine, game } = infosStore.installDefaults ?? {};

    return [...(engine ? [{ type: "engine" as const, id: engine }] : []), ...(game ? [{ type: "game" as const, id: game }] : [])];
}

function isInstalled(ref: ContentRef) {
    switch (ref.type) {
        case "engine":
            return installedEngineVersions.value.some((engine) => engine.id === ref.id);
        case "game":
            return gameStore.availableGameVersions.has(ref.id);
        case "map":
            return mapsStore.availableMapNames.has(ref.id);
    }
}

// Missing and nothing in the client can supply it, so whatever needs it cannot be played.
function isUnavailable(ref: ContentRef) {
    return !canAcquire(ref.type) && !isInstalled(ref);
}

function refusalMessageKey(refusal: EditionRefusal) {
    return refusalMessageKeys[refusal];
}

export const editionLogic = {
    officialContent: readonly(officialContent),
    toggleOfficialContent: () => {
        officialContentShown.value = !officialContentShown.value;
    },
    canAcquire,
    isInstallationIncomplete,
    isUnavailable,
    refusalMessageKey,
};
