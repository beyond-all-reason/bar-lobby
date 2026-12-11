// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { notificationsApi } from "@renderer/api/notifications";
import { t } from "@renderer/i18n";
import { alertQueueListFailed } from "@renderer/composables/useMatchmakingActions";
import type { GameLaunchAction, Ui } from "@renderer/logic/ui";
import { router } from "@renderer/router";

function openMatchmaking() {
    router.push("/play/matchmaking");
}

const gameLaunchFailureText: Record<GameLaunchAction, string> = {
    startBattle: "startBattle failed",
    launchScript: "launchScript failed",
    watchReplay: "watchReplay failed",
};

export const appUi: Ui = {
    matchWaiting: openMatchmaking,
    queuesJoined() {
        notificationsApi.alert({ text: "Successfully joined matchmaking queue(s)", severity: "info" });
    },
    queueListFailed: alertQueueListFailed,
    userSubscribeFailed() {
        notificationsApi.alert({ text: "Tachyon error with user/subscribeUpdates", severity: "error" });
    },
    userUnsubscribeFailed() {
        notificationsApi.alert({ text: "Tachyon error with user/unsubscribeUpdates", severity: "error" });
    },
    friendListFailed() {
        notificationsApi.alert({ severity: "error", text: "Failed to fetch friend list." });
    },
    contentDownloadFailed() {
        notificationsApi.alert({ text: "Content download failed.", severity: "error" });
    },
    contentRemovalFailed() {
        notificationsApi.alert({ text: "Content removal failed.", severity: "error" });
    },
    gameDownloadFailed() {
        notificationsApi.alert({ text: "Game download failed.", severity: "error" });
    },
    gameLaunchFailed(action) {
        notificationsApi.alert({ text: gameLaunchFailureText[action], severity: "error" });
    },
    mapDownloadFailed() {
        notificationsApi.alert({ text: "Map download failed.", severity: "error" });
    },
    botOptionsNotApplied() {
        notificationsApi.alert({ text: t("lobby.components.battle.botParticipant.optionsNotApplied"), severity: "warning" });
    },
    battleContentRequired() {
        notificationsApi.alert({ text: t("lobby.components.misc.initialSetup.contentRequired"), severity: "error" });
    },
};
