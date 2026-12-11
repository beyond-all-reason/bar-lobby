// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { getLobbyServer } from "@main/config/server";
import { authenticate, type AuthorizationBrowserLaunch, renewAccessToken, TokenRequestError, TokenResponse } from "@main/oauth2/oauth2";
import { Signal } from "$/jaz-ts-utils/signal";
import type { StoredIdentity } from "@main/model/user";
import { accountService } from "@main/services/account.service";
import { logger } from "@main/utils/logger";
import { ipcMain, type BarIpcWebContents } from "@main/typed-ipc";

const log = logger("auth-service");

export type AuthLossReason = "signed-out" | "expired" | "error";

export interface AuthState {
    authenticated: boolean;
    reason?: AuthLossReason;
}

export type AuthBrowserLaunch = AuthorizationBrowserLaunch;

const RENEW_AT_FRACTION_OF_LIFETIME = 0.5;
const TRANSIENT_RETRY_MS = 60 * 1000;

let renewalTimer: NodeJS.Timeout | undefined;
let renewalInFlight: Promise<void> | undefined;
let authenticated = false;

// Bumped by every sign out. A sign in or renewal started before one belongs to a
// session that has ended, and whatever tokens it brings back must not be kept.
let session = 0;

// Raised whenever the session starts or ends. Kept apart from the IPC wiring so
// that telling the renderer is one subscriber rather than the only way anything
// hears about it.
const onChanged = new Signal<AuthState>();
const onBrowserLaunch = new Signal<AuthBrowserLaunch | null>();

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function kindOf(error: unknown): TokenRequestError["kind"] {
    return error instanceof TokenRequestError ? error.kind : "protocol";
}

function setAuthenticated(next: boolean, reason?: AuthLossReason) {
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
async function storeTokens({ token, refreshToken, expiresIn }: TokenResponse, server: string) {
    await accountService.saveTokens({
        token,
        refreshToken,
        expiresAt: Date.now() + expiresIn * 1000,
        server,
    });

    scheduleRenewal(expiresIn * 1000 * RENEW_AT_FRACTION_OF_LIFETIME);
}

async function renew(): Promise<void> {
    if (renewalInFlight) return renewalInFlight;

    renewalInFlight = renewOnce().finally(() => {
        renewalInFlight = undefined;
    });

    return renewalInFlight;
}

async function renewOnce(): Promise<void> {
    const refreshToken = await accountService.getRefreshToken();
    if (!refreshToken) {
        stopRenewal();
        setAuthenticated(false, "expired");
        return;
    }

    const startedIn = session;
    const server = getLobbyServer();
    try {
        const tokens = await renewAccessToken(refreshToken);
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

async function acquireTokens(interactive: boolean, reportBrowserLaunch: (launch: AuthBrowserLaunch) => void): Promise<TokenResponse> {
    const refreshToken = await accountService.getRefreshToken();
    if (!refreshToken) {
        if (!interactive) throw new TokenRequestError("invalid_grant", "No stored credentials");

        return authenticate(reportBrowserLaunch);
    }

    try {
        return await renewAccessToken(refreshToken);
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

        return authenticate(reportBrowserLaunch);
    }
}

async function signIn(interactive: boolean) {
    const startedIn = session;
    const server = getLobbyServer();
    let launchedBrowser = false;
    const reportBrowserLaunch = (launch: AuthBrowserLaunch) => {
        if (startedIn !== session) return;
        launchedBrowser = true;
        onBrowserLaunch.dispatch(launch);
    };
    try {
        const tokens = await acquireTokens(interactive, reportBrowserLaunch);
        // Sign out doesn't wait for the browser, so the session this was for may be gone.
        if (startedIn !== session) {
            log.info("Discarding a sign in that finished after sign out");
            throw new Error("Signed out before sign in finished");
        }
        await storeTokens(tokens, server);
        setAuthenticated(true);
        log.info("Signed in");
    } catch (error) {
        // A newer session may have started since, and it is not this sign in's to end.
        if (startedIn !== session) throw error;

        const kind = kindOf(error);
        log.error(`Sign in failed (${kind}): ${describeError(error)}`);

        stopRenewal();
        setAuthenticated(false, kind === "invalid_grant" ? "expired" : "error");

        throw error;
    } finally {
        if (launchedBrowser && startedIn === session) {
            onBrowserLaunch.dispatch(null);
        }
    }
}

// Signing out destroys the stored credentials outright. Keeping the refresh
// token behind the user's back is what made a separate "change account" action
// necessary, and whether to sign in on launch is a setting of its own.
async function signOut() {
    session++;
    stopRenewal();
    onBrowserLaunch.dispatch(null);
    await accountService.wipe();
    setAuthenticated(false, "signed-out");
}

// Callers get a token that is good right now, or an empty string. Timers don't
// fire while the machine is asleep, so a scheduled renewal is not a guarantee.
async function getAccessToken(): Promise<string> {
    const token = await accountService.getToken();
    if (token && accountService.getExpiresAt() > Date.now()) return token;

    await renew();

    const renewed = await accountService.getToken();
    return renewed && accountService.getExpiresAt() > Date.now() ? renewed : "";
}

function state(): AuthState {
    return { authenticated };
}

// Identity arrives over the socket rather than from the token exchange, so it
// reaches us separately from everything else the session holds. Failing to store
// it costs the name shown before the next connection and nothing more, so it is
// not worth handing back to whoever passed it in.
async function setIdentity(identity: StoredIdentity) {
    try {
        await accountService.saveIdentity(identity);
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

function registerIpcHandlers(webContents: BarIpcWebContents) {
    onChanged.add((next) => webContents.send("auth:changed", next));
    onBrowserLaunch.add((launch) => webContents.send("auth:browserLaunch", launch));

    ipcMain.handle("auth:login", (_event, interactive) => signIn(interactive ?? true));
    ipcMain.handle("auth:logout", () => signOut());
    ipcMain.handle("auth:hasCredentials", async () => Boolean(await accountService.getRefreshToken()));
    ipcMain.handle("auth:state", () => state());
    ipcMain.handle("auth:identity", () => accountService.getIdentity());
}

export const authService = {
    init,
    registerIpcHandlers,
    getAccessToken,
    setIdentity,
    onChanged,
    onBrowserLaunch,
};
