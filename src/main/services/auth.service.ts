// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { EDITION_FEATURES } from "@main/config/edition";
import { getLobbyServer } from "@main/config/server";
import { type AccessTokenResponse, authenticate, renewAccessToken, TokenRequestError, TokenResponse } from "@main/oauth2/oauth2";
import { acquireSteamAccessToken } from "@main/oauth2/steam-session";
import { Signal } from "$/jaz-ts-utils/signal";
import type { StoredIdentity } from "@main/model/user";
import { accountService } from "@main/services/account.service";
import { settingsService } from "@main/services/settings.service";
import { steamService } from "@main/services/steam.service";
import { logger } from "@main/utils/logger";
import { ipcMain, type BarIpcWebContents } from "@main/typed-ipc";
import type { AuthLossReason, AuthState, BeforeOnlineStep, SignInResult } from "@shared/auth";

export type { AuthLossReason, AuthState } from "@shared/auth";

const log = logger("auth-service");

/**
 * The Steam edition signs in through Steam alone, never the browser, and stays offline when it can't. Its
 * session is held in memory and never written to disk: it renews by exchanging a new ticket, so it always
 * belongs to whoever is signed in to Steam. Until the account is linked, so is the identity.
 */
const signsInThroughSteam = () => EDITION_FEATURES.steamApi;
let steamToken: { token: string; expiresAt: number } | undefined;
let steamIdentity: StoredIdentity | undefined;

const STEAM_FINAL_KINDS: TokenRequestError["kind"][] = ["steam_disabled", "steam_banned", "steam_not_owned"];

const RENEW_AT_FRACTION_OF_LIFETIME = 0.5;
const TRANSIENT_RETRY_MS = 60 * 1000;

let renewalTimer: NodeJS.Timeout | undefined;
let renewalInFlight: Promise<void> | undefined;
let authenticated = false;
let lossReason: AuthLossReason | undefined;

// Bumped by every sign out. A sign in or renewal started before one belongs to a
// session that has ended, and whatever tokens it brings back must not be kept.
let session = 0;

// Raised whenever the session starts or ends. Kept apart from the IPC wiring so
// that telling the renderer is one subscriber rather than the only way anything
// hears about it.
const onChanged = new Signal<AuthState>();

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function kindOf(error: unknown): TokenRequestError["kind"] {
    return error instanceof TokenRequestError ? error.kind : "protocol";
}

function lossReasonOf(kind: TokenRequestError["kind"]): AuthLossReason {
    switch (kind) {
        case "invalid_grant":
            return "expired";
        case "steam_unavailable":
            return "steam-unavailable";
        case "steam_disabled":
            return "steam-disabled";
        case "steam_rejected":
            return "steam-rejected";
        case "steam_banned":
            return "steam-banned";
        case "steam_not_owned":
            return "steam-not-owned";
        case "steam_api_unavailable":
            return "steam-api-unavailable";
        default:
            return "error";
    }
}

function setAuthenticated(next: boolean, reason?: AuthLossReason) {
    // Kept even when nothing changes, so a failed sign in says why.
    lossReason = next ? undefined : reason;
    if (authenticated === next) return;

    authenticated = next;
    onChanged.dispatch({ authenticated, reason });
}

function stopRenewal() {
    if (!renewalTimer) return;

    clearTimeout(renewalTimer);
    renewalTimer = undefined;
}

function scheduleRenewal(delayMs: number) {
    stopRenewal();
    renewalTimer = setTimeout(() => void renew(), delayMs);
}

// The issuer is the server in use when the request was made. The setting can
// change while a browser sign in is waiting, so it is not read back afterwards.
async function storeTokens({ token, refreshToken, expiresIn, scope }: TokenResponse, server: string) {
    await accountService.saveTokens({
        token,
        refreshToken,
        expiresAt: Date.now() + expiresIn * 1000,
        scope,
        server,
    });

    scheduleRenewal(expiresIn * 1000 * RENEW_AT_FRACTION_OF_LIFETIME);
}

function storeSteamToken({ token, expiresIn }: AccessTokenResponse) {
    steamToken = { token, expiresAt: Date.now() + expiresIn * 1000 };
    scheduleRenewal(expiresIn * 1000 * RENEW_AT_FRACTION_OF_LIFETIME);
}

async function renew(): Promise<void> {
    if (renewalInFlight) return renewalInFlight;

    renewalInFlight = renewOnce().finally(() => {
        renewalInFlight = undefined;
    });

    return renewalInFlight;
}

// A renewal with nothing to renew, as when any caller asks for a token while signed out. A sign in that failed
// already said why, and that stays.
function noSessionToRenew() {
    stopRenewal();
    setAuthenticated(false, lossReason ?? "expired");
}

async function renewSteamOnce(): Promise<void> {
    if (!steamToken) return noSessionToRenew();

    const startedIn = session;
    try {
        const token = await acquireSteamAccessToken();
        if (startedIn !== session) {
            log.info("Discarding a renewal that finished after sign out");
            return;
        }
        storeSteamToken(token);
        setAuthenticated(true);
        log.info("Renewed access token through Steam");
    } catch (error) {
        if (startedIn !== session) return;
        const kind = kindOf(error);
        log.error(`Token renewal through Steam failed (${kind}): ${describeError(error)}`);
        // As for a refresh token: while the current token still works, keep the session and try again. Unless
        // trying again can't help: the server has turned Steam sign-in off, or won't sign this account in.
        if (!STEAM_FINAL_KINDS.includes(kind) && steamToken.expiresAt > Date.now()) {
            scheduleRenewal(TRANSIENT_RETRY_MS);
            return;
        }
        stopRenewal();
        steamToken = undefined;
        setAuthenticated(false, lossReasonOf(kind));
    }
}

async function renewOnce(): Promise<void> {
    if (signsInThroughSteam()) return renewSteamOnce();

    const refreshToken = await accountService.getRefreshToken();
    if (!refreshToken) return noSessionToRenew();

    const startedIn = session;
    const server = getLobbyServer();
    try {
        const tokens = await renewAccessToken(refreshToken, accountService.getScope());
        if (startedIn !== session) {
            log.info("Discarding a renewal that finished after sign out");
            return;
        }
        await storeTokens(tokens, server);
        setAuthenticated(true);
        log.info("Renewed access token");
    } catch (error) {
        if (startedIn !== session) return;
        await onRenewalFailed(error);
    }
}

async function onRenewalFailed(error: unknown) {
    const kind = kindOf(error);
    log.error(`Token renewal failed (${kind}): ${describeError(error)}`);

    if (kind === "invalid_grant") {
        stopRenewal();
        await accountService.wipe();
        setAuthenticated(false, "expired");
        return;
    }

    // Renewal runs at half the token's lifetime, so there is usually still a
    // working access token. Keep the session and retry until it really expires.
    if (accountService.getExpiresAt() > Date.now()) {
        scheduleRenewal(TRANSIENT_RETRY_MS);
        return;
    }

    stopRenewal();
    setAuthenticated(false, "error");
}

async function acquireTokens(interactive: boolean): Promise<TokenResponse> {
    const refreshToken = await accountService.getRefreshToken();
    if (!refreshToken) {
        if (!interactive) throw new TokenRequestError("invalid_grant", "No stored credentials");

        return authenticate();
    }

    try {
        return await renewAccessToken(refreshToken, accountService.getScope());
    } catch (error) {
        const kind = kindOf(error);
        // Only invalid_grant says for certain that the token is dead, so only that
        // drops it unasked. Someone choosing to sign in is better served by a fresh
        // browser sign in than by the same refused token every time they click,
        // which left changing servers as the only way to clear it.
        const dead = kind === "invalid_grant" || (interactive && kind === "rejected");
        if (!dead) throw error;

        await accountService.wipe();
        if (!interactive) throw error;

        // Without this, the first sign in after the server drops our refresh
        // token always fails and the user has to click again.
        log.info(`Stored refresh token was rejected (${kind}), falling back to interactive sign in`);

        return authenticate();
    }
}

type BeforeOnlineStepSource = () => Promise<BeforeOnlineStep | undefined>;
const stepSources: BeforeOnlineStepSource[] = [];

// Services that need a step register here, so this one needn't know about them.
function addBeforeOnlineStep(source: BeforeOnlineStepSource) {
    stepSources.push(source);
}

// A step that can't be worked out is left out: none of them is worth staying offline for.
async function beforeOnlineSteps(): Promise<BeforeOnlineStep[]> {
    if (!signsInThroughSteam()) return [];

    const steps: BeforeOnlineStep[] = settingsService.getSettings().devMode ? [{ kind: "noop" }] : [];
    for (const source of stepSources) {
        try {
            const step = await source();
            if (step) steps.push(step);
        } catch (error) {
            log.warn(`Skipping a step before going online: ${describeError(error)}`);
        }
    }
    return steps;
}

async function signIn(interactive: boolean): Promise<SignInResult> {
    const startedIn = session;
    const server = getLobbyServer();
    // Sign out doesn't wait for the browser or Steam, so the session this was for may be gone.
    const checkStillWanted = () => {
        if (startedIn !== session) {
            log.info("Discarding a sign in that finished after sign out");
            throw new Error("Signed out before sign in finished");
        }
    };
    try {
        if (signsInThroughSteam()) {
            const token = await acquireSteamAccessToken();
            checkStillWanted();
            storeSteamToken(token);
        } else {
            const tokens = await acquireTokens(interactive);
            checkStillWanted();
            await storeTokens(tokens, server);
        }
        setAuthenticated(true);
        log.info(signsInThroughSteam() ? "Signed in through Steam" : "Signed in");

        return { steps: await beforeOnlineSteps() };
    } catch (error) {
        // A newer session may have started since, and it is not this sign in's to end.
        if (startedIn !== session) throw error;

        const kind = kindOf(error);
        log.error(`Sign in failed (${kind}): ${describeError(error)}`);

        stopRenewal();
        setAuthenticated(false, lossReasonOf(kind));

        throw error;
    }
}

/**
 * After a link the server revokes every token of both accounts, and the client can't know which account
 * survived. The Steam session ends here without being a sign out, so the renderer signs in through Steam again.
 */
function discardSteamSessionAfterLink() {
    session++;
    stopRenewal();
    steamToken = undefined;
    steamIdentity = undefined;
    setAuthenticated(false, "expired");
}

// The server refused the current token before its time, so get a new one now.
async function renewSteamSessionNow(): Promise<void> {
    await renew();
}

function hasSteamSession(): boolean {
    return signsInThroughSteam() && !!steamToken;
}

// Signing out destroys the stored credentials outright. Keeping the refresh
// token behind the user's back is what made a separate "change account" action
// necessary, and whether to sign in on launch is a setting of its own.
async function signOut() {
    session++;
    stopRenewal();
    if (signsInThroughSteam()) {
        steamToken = undefined;
        steamIdentity = undefined;
    } else {
        await accountService.wipe();
    }
    setAuthenticated(false, "signed-out");
}

// Callers get a token that is good right now, or an empty string. Timers don't
// fire while the machine is asleep, so a scheduled renewal is not a guarantee.
async function getAccessToken(): Promise<string> {
    const token = await usableToken();
    if (token) return token;

    await renew();

    return usableToken();
}

async function usableToken(): Promise<string> {
    const { token, expiresAt } = await currentToken();

    return token && expiresAt > Date.now() ? token : "";
}

async function currentToken(): Promise<{ token: string; expiresAt: number }> {
    if (signsInThroughSteam()) return steamToken ?? { token: "", expiresAt: 0 };

    return { token: await accountService.getToken(), expiresAt: accountService.getExpiresAt() };
}

function state(): AuthState {
    return { authenticated, reason: lossReason };
}

// Identity arrives over the socket rather than from the token exchange, so it
// reaches us separately from everything else the session holds. Failing to store
// it costs the name shown before the next connection and nothing more, so it is
// not worth handing back to whoever passed it in.
async function setIdentity(identity: StoredIdentity) {
    const server = getLobbyServer();
    if (signsInThroughSteam()) {
        steamIdentity = identity;
        if (!accountService.isLinked(server)) return;
    }
    try {
        await accountService.saveIdentity(identity, server);
    } catch (error) {
        log.error(`Could not store the account identity: ${describeError(error)}`);
    }
}

// Config can bring a new default server between runs, which moves everyone who
// hasn't picked one. Credentials from the old server mean nothing to the new one
// and shouldn't be handed to it, so they go before anything tries to use them.
async function init() {
    await accountService.init();

    const issuer = accountService.getServer();
    const server = getLobbyServer();
    if ((await accountService.getRefreshToken()) && issuer !== server) {
        log.info(`Stored credentials were issued by ${issuer ?? "an unrecorded server"}, not ${server}, discarding them`);
        await accountService.wipe();
    }
}

// A linked Steam account keeps its identity on disk, so its name is there before the socket is.
function identity(): StoredIdentity | undefined {
    if (!signsInThroughSteam()) return accountService.getIdentity();

    if (steamIdentity) return steamIdentity;
    const server = getLobbyServer();

    return accountService.isLinked(server) && accountService.getIdentityServer() === server ? accountService.getIdentity() : undefined;
}

function registerIpcHandlers(webContents: BarIpcWebContents) {
    onChanged.add((next) => webContents.send("auth:changed", next));

    ipcMain.handle("auth:login", (_event, interactive) => signIn(interactive ?? true));
    ipcMain.handle("auth:logout", () => signOut());
    // Steam is the Steam edition's credentials: whenever it is there, a sign in can be tried without a browser.
    ipcMain.handle("auth:hasCredentials", async () => (signsInThroughSteam() ? steamService.getStatus().available : Boolean(await accountService.getRefreshToken())));
    ipcMain.handle("auth:state", () => state());
    ipcMain.handle("auth:identity", () => identity());
}

export const authService = {
    init,
    registerIpcHandlers,
    getAccessToken,
    setIdentity,
    onChanged,
    addBeforeOnlineStep,
    hasSteamSession,
    renewSteamSessionNow,
    discardSteamSessionAfterLink,
};
