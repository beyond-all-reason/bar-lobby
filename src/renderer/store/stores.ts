// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { initContentsStore } from "@renderer/store/contents.store";
import { initDownloadsStore } from "@renderer/store/downloads.store";
import { initEnginesStore } from "@renderer/store/engine.store";
import { initGameStore } from "@renderer/store/game.store";
import { connectionLogic, initConnectionLogic } from "@renderer/logic/connection";
import { initInfosLogic } from "@renderer/logic/infos";
import { initLegalLogic } from "@renderer/logic/legal";
import { initMatchmakingLogic } from "@renderer/logic/matchmaking";
import { initMeLogic } from "@renderer/logic/me";
import { initPartyLogic } from "@renderer/logic/party";
import { initSingleplayerLogic, singleplayerLogic } from "@renderer/logic/singleplayer";
import { initEngineSettingsLogic } from "@renderer/logic/engine-settings";

import { initSettingsLogic } from "@renderer/logic/settings";
import { initTachyonStore } from "@renderer/store/tachyon.store";
import { initUsersStore } from "@renderer/store/users.store";
import { initLobbyStore } from "./lobby.store";
import { initChatStore } from "@renderer/store/chat.store";
import { initConfigStore } from "@renderer/store/config.store";
import { initCustomLobbiesStore } from "@renderer/store/custom-lobbies.store";

export async function initPreMountStores() {
    const settings = initSettingsLogic();
    const infos = initInfosLogic();
    await Promise.all([
        Promise.all([initConfigStore(), settings]).then(() => initCustomLobbiesStore()),
        infos,
        initSingleplayerLogic(),
        initEngineSettingsLogic(),
        initGameStore(),
        initContentsStore(),
        initDownloadsStore(),
        initEnginesStore(),
        Promise.all([initConnectionLogic(), initTachyonStore()]).then(() =>
            Promise.all([
                initMatchmakingLogic(),
                initUsersStore(),
                // The stored identity goes in first, so the user/self a restored socket sends replaces it rather than the other way round.
                // The rest is what decides whether to restore one at all.
                Promise.all([initMeLogic(), initLegalLogic(), settings, infos]).then(restoreSessionInBackground),
                initLobbyStore(),
                initChatStore(),
                initPartyLogic(),
            ])
        ),
    ]);
    // The main menu offers to continue a campaign. Not awaited, so a long scan doesn't hold the client back.
    void singleplayerLogic.loadContent();
}

// Not waited for: it signs in and connects over the network, and the window stays empty until this file is done.
function restoreSessionInBackground() {
    connectionLogic.restoreSession().catch((error) => console.error("Could not restore the previous session", error));
}
