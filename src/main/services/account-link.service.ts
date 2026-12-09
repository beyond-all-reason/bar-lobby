// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { getLobbyServer } from "@main/config/server";
import { AccountLinkError, type AuthorizationServerMetadata, authenticate, fetchAuthorizationServerMetadata, fetchUserInfo, requestAccountLink, TokenRequestError } from "@main/oauth2/oauth2";
import { accountService } from "@main/services/account.service";
import { authService } from "@main/services/auth.service";
import { steamService } from "@main/services/steam.service";
import { ipcMain } from "@main/typed-ipc";
import { logger } from "@main/utils/logger";
import { overIpc } from "@main/utils/over-ipc";
import type { BeforeOnlineStep, LinkCandidates, LinkErrorCode, LinkStatus } from "@shared/auth";

const log = logger("account-link.service.ts");

/**
 * Links a BAR account to the Steam session's account, following the Tachyon spec's account linking. The BAR
 * account's token is held in memory, only between signing in to it and the player confirming, and is never
 * stored: it was asked for without a refresh token, since it has no use after the link.
 */
let linkToken: { token: string; expiresAt: number } | undefined;
let signingIn = false;

const canLink = (meta: AuthorizationServerMetadata) => !!meta.accountLinkEndpoint && !!meta.userinfoEndpoint;

function reasonOf(error: unknown): LinkErrorCode {
    if (error instanceof AccountLinkError) return error.code === "invalid-token" ? "error" : error.code;
    if (error instanceof TokenRequestError) {
        if (error.code === "access_denied") return "cancelled";
        if (error.kind === "network" || error.kind === "server") return "unavailable";
    }
    return "error";
}

async function status(): Promise<LinkStatus> {
    const linked = accountService.isLinked();
    if (!authService.hasSteamSession()) return { supported: false, linked };

    return { supported: canLink(await fetchAuthorizationServerMetadata()), linked };
}

async function begin(): Promise<LinkCandidates> {
    if (!authService.hasSteamSession()) throw new AccountLinkError("not-supported", "There is no Steam session to link to");
    if (signingIn) throw new AccountLinkError("error", "A sign-in for linking is already open");

    const meta = await fetchAuthorizationServerMetadata();
    if (!canLink(meta)) throw new AccountLinkError("not-supported", "The server doesn't offer account linking");

    linkToken = undefined;
    signingIn = true;
    try {
        const { token, expiresIn } = await authenticate("link");
        const [steamAccount, barAccount] = await Promise.all([fetchUserInfo(meta, await authService.getAccessToken()), fetchUserInfo(meta, token)]);
        if (steamAccount.sub === barAccount.sub) {
            throw new AccountLinkError("same-account", "Both sign-ins are the same account");
        }

        linkToken = { token, expiresAt: Date.now() + expiresIn * 1000 };
        const steam = steamService.getStatus();

        return { steamName: steamAccount.preferredUsername ?? (steam.available ? steam.personaName : ""), barName: barAccount.preferredUsername };
    } finally {
        signingIn = false;
    }
}

// The server can refuse the Steam token before its time, as when it was revoked; one new token is worth a try.
async function sendLink(meta: AuthorizationServerMetadata, token: string) {
    try {
        await requestAccountLink(meta, await authService.getAccessToken(), token);
    } catch (error) {
        if (!(error instanceof AccountLinkError) || error.code !== "invalid-token") throw error;
        log.info("The link refused the Steam session's token, renewing it and trying once more");
        await authService.renewSteamSessionNow();
        await requestAccountLink(meta, await authService.getAccessToken(), token);
    }
}

// Failures after which the BAR sign-in is of no further use.
const SPENT_BY: LinkErrorCode[] = ["invalid-link-token", "already-linked", "same-account"];

async function confirm(): Promise<void> {
    const pending = linkToken;
    if (!pending || pending.expiresAt <= Date.now()) {
        linkToken = undefined;
        throw new AccountLinkError("invalid-link-token", "The sign-in for linking has expired");
    }

    try {
        await sendLink(await fetchAuthorizationServerMetadata(), pending.token);
    } catch (error) {
        if (SPENT_BY.includes(reasonOf(error))) linkToken = undefined;
        throw error;
    }

    linkToken = undefined;
    log.info("Accounts linked; signing in through Steam again");
    try {
        await accountService.markLinked();
    } catch (error) {
        log.error(`Could not record the link: ${error instanceof Error ? error.message : String(error)}`);
    }
    authService.discardSteamSessionAfterLink();
}

function cancel() {
    linkToken = undefined;
}

/**
 * Offered once per Steam profile: the browser sign-in this install keeps in `local`, for the same server, is
 * someone the Steam account isn't linked to yet. User info answers that before the socket opens.
 */
async function offerLinkStep(): Promise<BeforeOnlineStep | undefined> {
    if (accountService.isLinked() || accountService.wasLinkPromptShown()) return undefined;

    const local = await accountService.readStandaloneIdentity(getLobbyServer());
    if (!local) return undefined;

    const meta = await fetchAuthorizationServerMetadata();
    if (!canLink(meta)) return undefined;

    const steamAccount = await fetchUserInfo(meta, await authService.getAccessToken());
    if (steamAccount.sub === local.userId) return undefined;

    return { kind: "offerLink", localName: local.displayName || local.username };
}

function init() {
    authService.addBeforeOnlineStep(offerLinkStep);
}

function registerIpcHandlers() {
    ipcMain.handle("auth:link:status", () => overIpc(status, reasonOf));
    ipcMain.handle("auth:link:begin", () => overIpc(begin, reasonOf));
    ipcMain.handle("auth:link:confirm", () => overIpc(confirm, reasonOf));
    ipcMain.handle("auth:link:cancel", () => overIpc(async () => cancel(), reasonOf));
    ipcMain.handle("auth:link:dismissPrompt", () => overIpc(() => accountService.markLinkPromptShown(), reasonOf));
}

export const accountLinkService = {
    init,
    registerIpcHandlers,
    status,
    begin,
    confirm,
    cancel,
};
