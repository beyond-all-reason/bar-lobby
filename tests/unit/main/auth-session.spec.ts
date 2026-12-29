// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

/* eslint-disable @typescript-eslint/no-explicit-any */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { AuthState } from "@main/services/auth.service";

const { TokenRequestError } = vi.hoisted(() => {
    class TokenRequestError extends Error {
        readonly kind: string;

        constructor(kind: string, message: string) {
            super(message);
            this.kind = kind;
        }
    }

    return { TokenRequestError };
});

const oauth2 = vi.hoisted(() => ({
    authenticate: vi.fn(),
    renewAccessToken: vi.fn(),
}));

const account = vi.hoisted(() => {
    const state = {
        token: "",
        refreshToken: "",
        expiresAt: 0,
        server: undefined as string | undefined,
        scope: undefined as string | undefined,
        identity: undefined as unknown,
        identityServer: undefined as string | undefined,
        linkedOn: [] as string[],
    };

    return {
        state,
        service: {
            init: vi.fn(async () => {}),
            saveIdentity: vi.fn(async (identity: unknown, server: string) => {
                state.identity = identity;
                state.identityServer = server;
            }),
            getIdentity: () => state.identity,
            getIdentityServer: () => state.identityServer,
            saveTokens: vi.fn(async ({ token, refreshToken, expiresAt, scope, server }: any) => {
                state.token = token;
                state.refreshToken = refreshToken;
                state.expiresAt = expiresAt;
                state.scope = scope;
                state.server = server;
            }),
            getToken: async () => state.token,
            getRefreshToken: async () => state.refreshToken,
            getExpiresAt: () => state.expiresAt,
            getScope: () => state.scope,
            getServer: () => state.server,
            isLinked: (server: string) => state.linkedOn.includes(server),
            wipe: vi.fn(async () => {
                state.token = "";
                state.refreshToken = "";
                state.expiresAt = 0;
                state.server = undefined;
            }),
        },
    };
});

const ipc = vi.hoisted(() => ({ handlers: new Map<string, any>() }));

const lobby = vi.hoisted(() => ({ server: "wss://server4.beyondallreason.info" }));

const steam = vi.hoisted(() => ({
    edition: { steamApi: false },
    available: true,
    devMode: false,
    acquire: vi.fn(),
}));

vi.mock("@main/config/edition", () => ({ EDITION_FEATURES: steam.edition }));
vi.mock("@main/oauth2/steam-session", () => ({ acquireSteamAccessToken: steam.acquire }));
vi.mock("@main/services/settings.service", () => ({ settingsService: { getSettings: () => ({ devMode: steam.devMode }) } }));
vi.mock("@main/services/steam.service", () => ({ steamService: { getStatus: () => ({ available: steam.available }) } }));
vi.mock("@main/config/server", () => ({ getLobbyServer: () => lobby.server }));
vi.mock("@main/oauth2/oauth2", () => ({ ...oauth2, TokenRequestError }));
vi.mock("@main/services/account.service", () => ({ accountService: account.service }));
vi.mock("@main/utils/logger", () => ({
    logger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));
vi.mock("@main/typed-ipc", () => ({
    ipcMain: { handle: (channel: string, handler: any) => ipc.handlers.set(channel, handler) },
}));

const LIFETIME_SECONDS = 1800;
const RENEWAL_DUE_MS = (LIFETIME_SECONDS * 1000) / 2 + 10;
const TRANSIENT_RETRY_MS = 60 * 1000;

const freshTokens = (suffix: string) => ({
    token: `access-${suffix}`,
    refreshToken: `refresh-${suffix}`,
    expiresIn: LIFETIME_SECONDS,
    scope: "tachyon.lobby offline_access",
});

async function loadService() {
    vi.resetModules();
    ipc.handlers.clear();

    const webContents = { send: vi.fn() };
    const { authService } = await import("@main/services/auth.service");
    authService.registerIpcHandlers(webContents as any);

    return { authService, webContents };
}

const signIn = (interactive = true) => ipc.handlers.get("auth:login")!(null, interactive);

describe("auth session policy", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        oauth2.authenticate.mockReset();
        oauth2.renewAccessToken.mockReset();
        account.state.token = "";
        account.state.refreshToken = "";
        account.state.expiresAt = 0;
        account.state.server = undefined;
        account.state.identity = undefined;
        account.state.scope = undefined;
        account.state.identityServer = undefined;
        account.state.linkedOn = [];
        lobby.server = "wss://server4.beyondallreason.info";
        steam.edition.steamApi = false;
        steam.available = true;
        steam.devMode = false;
        steam.acquire.mockReset();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("persists the rotated refresh token", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValue(freshTokens("1"));

        await loadService();
        await signIn();

        expect(account.service.saveTokens).toHaveBeenCalledWith(expect.objectContaining({ token: "access-1", refreshToken: "refresh-1" }));
        expect(account.state.refreshToken).toBe("refresh-1");
    });

    it("renews with the scope the refresh token was granted", async () => {
        oauth2.authenticate.mockResolvedValue(freshTokens("1"));
        oauth2.renewAccessToken.mockResolvedValue(freshTokens("2"));

        await loadService();
        await signIn();
        await vi.advanceTimersByTimeAsync(RENEWAL_DUE_MS);

        expect(oauth2.renewAccessToken).toHaveBeenCalledWith("refresh-1", "tachyon.lobby offline_access");
    });

    it("records which server issued the tokens", async () => {
        oauth2.authenticate.mockResolvedValue(freshTokens("1"));

        await loadService();
        await signIn();

        expect(account.service.saveTokens).toHaveBeenCalledWith(expect.objectContaining({ server: "wss://server4.beyondallreason.info" }));
    });

    it("keeps credentials when a renewal fails for a transient reason", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValueOnce(freshTokens("1")).mockRejectedValueOnce(new TokenRequestError("server", "bad gateway"));

        const { webContents } = await loadService();
        await signIn();
        await vi.advanceTimersByTimeAsync(RENEWAL_DUE_MS);

        expect(account.service.wipe).not.toHaveBeenCalled();
        expect(account.state.refreshToken).toBe("refresh-1");
        expect(webContents.send).not.toHaveBeenCalledWith("auth:changed", expect.objectContaining({ authenticated: false }));
    });

    it("retries a transient failure without a further sign in", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValueOnce(freshTokens("1")).mockRejectedValueOnce(new TokenRequestError("network", "offline")).mockResolvedValueOnce(freshTokens("2"));

        await loadService();
        await signIn();
        await vi.advanceTimersByTimeAsync(RENEWAL_DUE_MS);
        await vi.advanceTimersByTimeAsync(60 * 1000 + 10);

        expect(account.state.refreshToken).toBe("refresh-2");
    });

    it("wipes and reports expiry when the server rejects the refresh token", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValueOnce(freshTokens("1")).mockRejectedValueOnce(new TokenRequestError("invalid_grant", "revoked"));

        const { webContents } = await loadService();
        await signIn();
        await vi.advanceTimersByTimeAsync(RENEWAL_DUE_MS);

        expect(account.service.wipe).toHaveBeenCalled();
        expect(webContents.send).toHaveBeenCalledWith("auth:changed", { authenticated: false, reason: "expired" });
    });

    it("falls back to interactive sign in when the stored refresh token is rejected", async () => {
        account.state.refreshToken = "stale";
        oauth2.renewAccessToken.mockRejectedValue(new TokenRequestError("invalid_grant", "revoked"));
        oauth2.authenticate.mockResolvedValue(freshTokens("1"));

        await loadService();
        await signIn();

        expect(oauth2.authenticate).toHaveBeenCalled();
        expect(account.state.refreshToken).toBe("refresh-1");
    });

    // A server that rotated the token away may answer invalid_request rather than invalid_grant.
    it("falls back to interactive sign in when the token endpoint refuses the stored refresh token otherwise", async () => {
        account.state.refreshToken = "stale";
        oauth2.renewAccessToken.mockRejectedValue(new TokenRequestError("rejected", "invalid_request: invalid request"));
        oauth2.authenticate.mockResolvedValue(freshTokens("1"));

        await loadService();
        await signIn();

        expect(account.service.wipe).toHaveBeenCalled();
        expect(oauth2.authenticate).toHaveBeenCalledOnce();
        expect(account.state.refreshToken).toBe("refresh-1");
    });

    // Only invalid_grant is certain enough to drop credentials nobody asked to sign in with.
    it("keeps the stored refresh token when a non-interactive sign in is refused otherwise", async () => {
        account.state.refreshToken = "stale";
        oauth2.renewAccessToken.mockRejectedValue(new TokenRequestError("rejected", "invalid_request: invalid request"));

        await loadService();

        await expect(signIn(false)).rejects.toThrow();
        expect(account.service.wipe).not.toHaveBeenCalled();
        expect(account.state.refreshToken).toBe("stale");
        expect(oauth2.authenticate).not.toHaveBeenCalled();
    });

    it.each(["network", "server", "protocol"])("keeps the stored refresh token and opens no browser when signing in fails with %s", async (kind) => {
        account.state.refreshToken = "kept";
        oauth2.renewAccessToken.mockRejectedValue(new TokenRequestError(kind, "unavailable"));

        await loadService();

        await expect(signIn()).rejects.toThrow();
        expect(account.service.wipe).not.toHaveBeenCalled();
        expect(account.state.refreshToken).toBe("kept");
        expect(oauth2.authenticate).not.toHaveBeenCalled();
    });

    it("does not open a browser for a non-interactive sign in", async () => {
        account.state.refreshToken = "stale";
        oauth2.renewAccessToken.mockRejectedValue(new TokenRequestError("invalid_grant", "revoked"));

        await loadService();

        await expect(signIn(false)).rejects.toThrow();
        expect(oauth2.authenticate).not.toHaveBeenCalled();
    });

    it("gives up once a transient failure outlasts the access token", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValueOnce(freshTokens("1")).mockRejectedValue(new TokenRequestError("server", "still down"));

        const { webContents } = await loadService();
        await signIn();

        // Past the lifetime plus a retry interval, so a retry is guaranteed to
        // fire after expiry whatever the renewal fraction is set to.
        await vi.advanceTimersByTimeAsync(LIFETIME_SECONDS * 1000 + TRANSIENT_RETRY_MS);

        expect(webContents.send).toHaveBeenCalledWith("auth:changed", { authenticated: false, reason: "error" });
        expect(account.service.wipe).not.toHaveBeenCalled();
    });

    it("announces each transition once", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValue(freshTokens("1"));

        const { webContents } = await loadService();
        await signIn();
        await vi.advanceTimersByTimeAsync(RENEWAL_DUE_MS);

        const announcements = webContents.send.mock.calls.filter(([channel]) => channel === "auth:changed");
        expect(announcements).toEqual([["auth:changed", { authenticated: true, reason: undefined }]]);
    });

    it("hands out the stored token while it is still good", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValue(freshTokens("1"));

        const { authService } = await loadService();
        await signIn();

        await expect(authService.getAccessToken()).resolves.toBe("access-1");
        expect(oauth2.renewAccessToken).toHaveBeenCalledTimes(1);
    });

    it("renews on demand when the stored token has expired", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValueOnce(freshTokens("1")).mockResolvedValueOnce(freshTokens("2"));

        const { authService } = await loadService();
        await signIn();
        account.state.expiresAt = Date.now() - 1;

        await expect(authService.getAccessToken()).resolves.toBe("access-2");
    });

    it("hands out nothing when an on demand renewal fails", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValueOnce(freshTokens("1")).mockRejectedValueOnce(new TokenRequestError("server", "down"));

        const { authService } = await loadService();
        await signIn();
        account.state.expiresAt = Date.now() - 1;

        await expect(authService.getAccessToken()).resolves.toBe("");
    });

    // Leaving the refresh token behind is what made a separate "change account"
    // action necessary, so signing out has to take both.
    it("drops both tokens on sign out", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValue(freshTokens("1"));

        const { webContents } = await loadService();
        await signIn();
        await ipc.handlers.get("auth:logout")!();

        expect(account.state.token).toBe("");
        expect(account.state.refreshToken).toBe("");
        expect(webContents.send).toHaveBeenCalledWith("auth:changed", { authenticated: false, reason: "signed-out" });
    });

    it("leaves nothing to sign back in with", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValue(freshTokens("1"));

        await loadService();
        await signIn();
        await ipc.handlers.get("auth:logout")!();

        expect(await ipc.handlers.get("auth:hasCredentials")!()).toBe(false);
    });

    it("still says it was signed out after something asks for a token", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValue(freshTokens("1"));
        const { authService } = await loadService();
        await signIn();
        await ipc.handlers.get("auth:logout")!();

        await expect(authService.getAccessToken()).resolves.toBe("");

        expect(ipc.handlers.get("auth:state")!()).toEqual({ authenticated: false, reason: "signed-out" });
    });

    it("stops renewing after sign out", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValue(freshTokens("1"));

        await loadService();
        await signIn();
        await ipc.handlers.get("auth:logout")!();

        oauth2.renewAccessToken.mockClear();
        await vi.advanceTimersByTimeAsync(LIFETIME_SECONDS * 1000);

        expect(oauth2.renewAccessToken).not.toHaveBeenCalled();
    });

    // Switching servers signs out without waiting on a browser page left open, so
    // the tokens it eventually hands back belong to a session that has ended.
    describe("a sign in still waiting when the session ends", () => {
        it("keeps nothing it brings back", async () => {
            const { promise, resolve } = Promise.withResolvers<ReturnType<typeof freshTokens>>();
            oauth2.authenticate.mockReturnValue(promise);

            const { webContents } = await loadService();
            const pending = signIn();
            await ipc.handlers.get("auth:logout")!();
            resolve(freshTokens("1"));

            await expect(pending).rejects.toThrow();
            expect(account.state.refreshToken).toBe("");
            expect(ipc.handlers.get("auth:state")!()).toEqual({ authenticated: false, reason: "signed-out" });
            expect(webContents.send).not.toHaveBeenCalledWith("auth:changed", expect.objectContaining({ authenticated: true }));
        });

        it("leaves a newer sign in alone when it fails", async () => {
            const { promise, reject } = Promise.withResolvers<ReturnType<typeof freshTokens>>();
            oauth2.authenticate.mockReturnValueOnce(promise).mockResolvedValueOnce(freshTokens("2"));

            const { webContents } = await loadService();
            const stale = signIn();
            await ipc.handlers.get("auth:logout")!();
            await signIn();
            reject(new TokenRequestError("network", "browser closed"));

            await expect(stale).rejects.toThrow();
            expect(account.state.refreshToken).toBe("refresh-2");
            expect(ipc.handlers.get("auth:state")!()).toEqual({ authenticated: true });
            expect(webContents.send).toHaveBeenLastCalledWith("auth:changed", { authenticated: true, reason: undefined });
        });

        it("records the server it started on, not the one switched to", async () => {
            const { promise, resolve } = Promise.withResolvers<ReturnType<typeof freshTokens>>();
            oauth2.authenticate.mockReturnValue(promise);

            await loadService();
            const pending = signIn();
            lobby.server = "wss://alpha.beyondallreason.info";
            resolve(freshTokens("1"));
            await pending;

            expect(account.state.server).toBe("wss://server4.beyondallreason.info");
        });
    });

    it("keeps nothing from a renewal that finishes after sign out", async () => {
        account.state.refreshToken = "refresh-0";
        const { promise, resolve } = Promise.withResolvers<ReturnType<typeof freshTokens>>();
        oauth2.renewAccessToken.mockResolvedValueOnce(freshTokens("1")).mockReturnValueOnce(promise);

        await loadService();
        await signIn();
        await vi.advanceTimersByTimeAsync(RENEWAL_DUE_MS);
        await ipc.handlers.get("auth:logout")!();
        resolve(freshTokens("2"));
        await vi.advanceTimersByTimeAsync(0);

        expect(account.state.refreshToken).toBe("");
        expect(ipc.handlers.get("auth:state")!()).toEqual({ authenticated: false, reason: "signed-out" });
    });

    // Identity reaches the session over the socket rather than from the token
    // exchange, so it comes in through here instead of past the owner to the store.
    it("stores an identity handed to it", async () => {
        const { authService } = await loadService();

        await authService.setIdentity({ userId: "42", username: "Hectwo", displayName: "Hectwo", countryCode: "GB" });

        expect(account.service.saveIdentity).toHaveBeenCalledWith({ userId: "42", username: "Hectwo", displayName: "Hectwo", countryCode: "GB" }, lobby.server);
        expect(ipc.handlers.get("auth:identity")!()).toEqual({ userId: "42", username: "Hectwo", displayName: "Hectwo", countryCode: "GB" });
    });

    // Losing it costs the name shown before the next connection, which is not
    // worth failing whoever handed it over.
    it("swallows a failure to store the identity", async () => {
        const { authService } = await loadService();
        account.service.saveIdentity.mockRejectedValueOnce(new Error("disk full"));

        await expect(authService.setIdentity({ userId: "42", username: "Hectwo", displayName: "Hectwo", countryCode: "GB" })).resolves.toBeUndefined();
    });

    it("brings the account store up itself rather than leaving it to the caller", async () => {
        const { authService } = await loadService();

        await authService.init();

        expect(account.service.init).toHaveBeenCalled();
    });

    // Config can move the default server between runs, and the old server's
    // tokens must not be offered to the new one.
    describe("on startup", () => {
        it("keeps credentials issued by the active server", async () => {
            account.state.refreshToken = "refresh-0";
            account.state.server = "wss://server4.beyondallreason.info";
            const { authService } = await loadService();

            await authService.init();

            expect(account.service.wipe).not.toHaveBeenCalled();
            expect(account.state.refreshToken).toBe("refresh-0");
        });

        it("discards credentials issued by a different server", async () => {
            account.state.refreshToken = "refresh-0";
            account.state.server = "wss://server4.beyondallreason.info";
            lobby.server = "wss://alpha.beyondallreason.info";
            const { authService } = await loadService();

            await authService.init();

            expect(account.service.wipe).toHaveBeenCalled();
            expect(account.state.refreshToken).toBe("");
        });

        it("discards credentials whose issuer was never recorded", async () => {
            account.state.refreshToken = "refresh-0";
            const { authService } = await loadService();

            await authService.init();

            expect(account.service.wipe).toHaveBeenCalled();
        });

        it("has nothing to discard when nothing is stored", async () => {
            const { authService } = await loadService();

            await authService.init();

            expect(account.service.wipe).not.toHaveBeenCalled();
        });
    });

    // Telling the renderer is one subscriber now rather than the thing that
    // switches notification on, so a change before IPC is wired still gets heard.
    it("reports a session change to a listener that is not the IPC bridge", async () => {
        account.state.refreshToken = "refresh-0";
        oauth2.renewAccessToken.mockResolvedValue(freshTokens("1"));

        vi.resetModules();
        const { authService } = await import("@main/services/auth.service");
        const heard: AuthState[] = [];
        authService.onChanged.add((next) => void heard.push(next));

        await authService.getAccessToken();

        expect(heard).toEqual([{ authenticated: true }]);
    });

    describe("on the Steam edition", () => {
        const steamToken = (suffix: string) => ({ token: `steam-${suffix}`, expiresIn: LIFETIME_SECONDS });
        const getState = (): AuthState => ipc.handlers.get("auth:state")!();

        beforeEach(() => {
            steam.edition.steamApi = true;
        });

        it("signs in through Steam alone, writing nothing to disk", async () => {
            steam.acquire.mockResolvedValueOnce(steamToken("1"));
            const { authService } = await loadService();

            await expect(signIn(true)).resolves.toEqual({ steps: [] });

            expect(oauth2.authenticate).not.toHaveBeenCalled();
            expect(oauth2.renewAccessToken).not.toHaveBeenCalled();
            expect(account.service.saveTokens).not.toHaveBeenCalled();
            expect(getState()).toEqual({ authenticated: true, reason: undefined });
            await expect(authService.getAccessToken()).resolves.toBe("steam-1");
        });

        it("asks dev mode's runs to go through the before-online steps", async () => {
            steam.devMode = true;
            steam.acquire.mockResolvedValueOnce(steamToken("1"));
            await loadService();

            await expect(signIn(true)).resolves.toEqual({ steps: [{ kind: "noop" }] });
        });

        it("renews by exchanging a new ticket", async () => {
            steam.acquire.mockResolvedValueOnce(steamToken("1")).mockResolvedValueOnce(steamToken("2"));
            const { authService } = await loadService();
            await signIn(true);

            await vi.advanceTimersByTimeAsync(RENEWAL_DUE_MS);

            expect(steam.acquire).toHaveBeenCalledTimes(2);
            await expect(authService.getAccessToken()).resolves.toBe("steam-2");
        });

        it("keeps the session through a failed renewal while its token works, then ends it saying why", async () => {
            steam.acquire.mockResolvedValueOnce(steamToken("1")).mockRejectedValue(new TokenRequestError("steam_unavailable", "Steam closed"));
            await loadService();
            await signIn(true);

            await vi.advanceTimersByTimeAsync(RENEWAL_DUE_MS);
            expect(getState().authenticated).toBe(true);

            await vi.advanceTimersByTimeAsync((LIFETIME_SECONDS * 1000) / 2 + TRANSIENT_RETRY_MS);
            expect(getState()).toEqual({ authenticated: false, reason: "steam-unavailable" });
        });

        it.each(["steam_banned", "steam_not_owned", "steam_disabled"])("ends the session at once when renewal fails with %s", async (kind) => {
            steam.acquire.mockResolvedValueOnce(steamToken("1")).mockRejectedValue(new TokenRequestError(kind, "no"));
            const { authService } = await loadService();
            await signIn(true);

            await vi.advanceTimersByTimeAsync(RENEWAL_DUE_MS);

            expect(getState().authenticated).toBe(false);
            expect(steam.acquire).toHaveBeenCalledTimes(2);
            await vi.advanceTimersByTimeAsync(TRANSIENT_RETRY_MS);
            expect(steam.acquire).toHaveBeenCalledTimes(2);
            await expect(authService.getAccessToken()).resolves.toBe("");
        });

        it.each([
            ["steam_unavailable", "steam-unavailable"],
            ["steam_disabled", "steam-disabled"],
            ["steam_rejected", "steam-rejected"],
            ["steam_banned", "steam-banned"],
            ["steam_not_owned", "steam-not-owned"],
            ["steam_api_unavailable", "steam-api-unavailable"],
            ["network", "error"],
        ])("stays offline when Steam sign in fails with %s, without opening a browser", async (kind, reason) => {
            steam.acquire.mockRejectedValueOnce(new TokenRequestError(kind, "failed"));
            await loadService();

            await expect(signIn(true)).rejects.toThrow("failed");

            expect(oauth2.authenticate).not.toHaveBeenCalled();
            expect(getState()).toEqual({ authenticated: false, reason });
        });

        it.each(["steam_banned", "steam_not_owned", "steam_disabled"])("still says why after something asks for a token once sign in failed with %s", async (kind) => {
            steam.acquire.mockRejectedValueOnce(new TokenRequestError(kind, "failed"));
            const { authService } = await loadService();
            await expect(signIn(true)).rejects.toThrow("failed");
            const { reason } = getState();

            await expect(authService.getAccessToken()).resolves.toBe("");

            expect(getState()).toEqual({ authenticated: false, reason });
        });

        it("ignores the standalone login stored on this machine", async () => {
            account.state.refreshToken = "refresh-standalone";
            steam.available = false;
            await loadService();

            expect(await ipc.handlers.get("auth:hasCredentials")!()).toBe(false);
            steam.available = true;
            expect(await ipc.handlers.get("auth:hasCredentials")!()).toBe(true);
        });

        it("keeps the identity in memory only, and drops it with the token on sign out", async () => {
            steam.acquire.mockResolvedValueOnce(steamToken("1"));
            const { authService } = await loadService();
            await signIn(true);
            const identity = { userId: "1", username: "player", displayName: "Player", countryCode: "" };

            await authService.setIdentity(identity);
            expect(ipc.handlers.get("auth:identity")!()).toEqual(identity);
            expect(account.service.saveIdentity).not.toHaveBeenCalled();

            await ipc.handlers.get("auth:logout")!();
            expect(ipc.handlers.get("auth:identity")!()).toBeUndefined();
            expect(account.service.wipe).not.toHaveBeenCalled();
            await expect(authService.getAccessToken()).resolves.toBe("");
            expect(steam.acquire).toHaveBeenCalledTimes(1);
        });

        it("adds the steps other services register, and skips one that fails", async () => {
            steam.acquire.mockResolvedValueOnce(steamToken("1"));
            const { authService } = await loadService();
            authService.addBeforeOnlineStep(async () => ({ kind: "noop" }));
            authService.addBeforeOnlineStep(async () => {
                throw new Error("user info down");
            });
            authService.addBeforeOnlineStep(async () => undefined);

            await expect(signIn(true)).resolves.toEqual({ steps: [{ kind: "noop" }] });
        });

        it("ends the session after a link without signing out, ready to sign in again", async () => {
            steam.acquire.mockResolvedValueOnce(steamToken("1")).mockResolvedValueOnce(steamToken("2"));
            const { authService } = await loadService();
            await signIn(true);

            authService.discardSteamSessionAfterLink();

            expect(authService.hasSteamSession()).toBe(false);
            expect(getState().authenticated).toBe(false);
            expect(account.service.wipe).not.toHaveBeenCalled();
            await vi.advanceTimersByTimeAsync(RENEWAL_DUE_MS);
            expect(steam.acquire).toHaveBeenCalledTimes(1);

            await signIn(false);
            await expect(authService.getAccessToken()).resolves.toBe("steam-2");
        });

        it("keeps the identity on disk once the account is linked", async () => {
            account.state.linkedOn = [lobby.server];
            account.state.identityServer = lobby.server;
            account.state.identity = { userId: "9", username: "kept", displayName: "Kept", countryCode: "" };
            steam.acquire.mockResolvedValueOnce(steamToken("1"));
            const { authService } = await loadService();
            expect(ipc.handlers.get("auth:identity")!()).toEqual(account.state.identity);

            await signIn(true);
            const identity = { userId: "1", username: "player", displayName: "Player", countryCode: "" };
            await authService.setIdentity(identity);

            expect(account.service.saveIdentity).toHaveBeenCalledWith(identity, lobby.server);
        });

        it("neither shows nor replaces a linked account's identity on another server", async () => {
            account.state.linkedOn = [lobby.server];
            account.state.identityServer = lobby.server;
            account.state.identity = { userId: "9", username: "kept", displayName: "Kept", countryCode: "" };
            lobby.server = "wss://other.example.com";
            const { authService } = await loadService();

            expect(ipc.handlers.get("auth:identity")!()).toBeUndefined();
            await authService.setIdentity({ userId: "1", username: "player", displayName: "Player", countryCode: "" });

            expect(account.service.saveIdentity).not.toHaveBeenCalled();
        });

        it("keeps nothing from a Steam sign in that finishes after sign out", async () => {
            let finish!: (value: unknown) => void;
            steam.acquire.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
            const { authService } = await loadService();
            const pending = signIn(true);

            await ipc.handlers.get("auth:logout")!();
            finish(steamToken("late"));

            await expect(pending).rejects.toThrow();
            await expect(authService.getAccessToken()).resolves.toBe("");
        });
    });
});
