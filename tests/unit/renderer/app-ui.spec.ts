// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@renderer/router", () => ({ router: { push: vi.fn() } }));
vi.mock("@renderer/api/notifications", () => ({ notificationsApi: { alert: vi.fn() } }));

const { router } = await import("@renderer/router");
const { notificationsApi } = await import("@renderer/api/notifications");
const { t } = await import("@renderer/i18n");
const { appUi } = await import("@renderer/ui");

describe("appUi", () => {
    beforeEach(() => {
        vi.mocked(router.push).mockClear();
        vi.mocked(notificationsApi.alert).mockClear();
    });

    it("opens the matchmaking view when a match is waiting", () => {
        appUi.matchWaiting();

        expect(router.push).toHaveBeenCalledWith("/play/matchmaking");
    });

    it("confirms joined queues with an info alert", () => {
        appUi.queuesJoined();

        expect(notificationsApi.alert).toHaveBeenCalledWith({ text: "Successfully joined matchmaking queue(s)", severity: "info" });
    });

    it("alerts when a queue list nobody asked for fails to load", () => {
        appUi.queueListFailed();

        expect(notificationsApi.alert).toHaveBeenCalledWith({ text: "Tachyon error: matchmaking/list", severity: "error" });
    });

    it("alerts when subscribing to user updates fails", () => {
        appUi.userSubscribeFailed();

        expect(notificationsApi.alert).toHaveBeenCalledWith({ text: "Tachyon error with user/subscribeUpdates", severity: "error" });
    });

    it("alerts when unsubscribing from user updates fails", () => {
        appUi.userUnsubscribeFailed();

        expect(notificationsApi.alert).toHaveBeenCalledWith({ text: "Tachyon error with user/unsubscribeUpdates", severity: "error" });
    });

    it("alerts when the friend list fails to load", () => {
        appUi.friendListFailed();

        expect(notificationsApi.alert).toHaveBeenCalledWith({ severity: "error", text: "Failed to fetch friend list." });
    });

    it("alerts when a content download fails", () => {
        appUi.contentDownloadFailed();

        expect(notificationsApi.alert).toHaveBeenCalledWith({ text: "Content download failed.", severity: "error" });
    });

    it("alerts when content removal fails", () => {
        appUi.contentRemovalFailed();

        expect(notificationsApi.alert).toHaveBeenCalledWith({ text: "Content removal failed.", severity: "error" });
    });

    it("alerts when a game download fails", () => {
        appUi.gameDownloadFailed();

        expect(notificationsApi.alert).toHaveBeenCalledWith({ text: "Game download failed.", severity: "error" });
    });

    it.each([
        ["startBattle", "startBattle failed"],
        ["launchScript", "launchScript failed"],
        ["watchReplay", "watchReplay failed"],
    ] as const)("alerts when %s fails", (action, expectedText) => {
        appUi.gameLaunchFailed(action);

        expect(notificationsApi.alert).toHaveBeenCalledWith({ text: expectedText, severity: "error" });
    });

    it("alerts when a map download fails", () => {
        appUi.mapDownloadFailed();

        expect(notificationsApi.alert).toHaveBeenCalledWith({ text: "Map download failed.", severity: "error" });
    });

    it("warns when bot options could not be applied", () => {
        appUi.botOptionsNotApplied();

        expect(notificationsApi.alert).toHaveBeenCalledWith({ text: t("lobby.components.battle.botParticipant.optionsNotApplied"), severity: "warning" });
    });

    it("alerts when required battle content is missing", () => {
        appUi.battleContentRequired();

        expect(notificationsApi.alert).toHaveBeenCalledWith({ text: t("lobby.components.misc.initialSetup.contentRequired"), severity: "error" });
    });
});
