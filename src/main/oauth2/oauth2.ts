// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { OAUTH_CLIENT_ID, OAUTH_SCOPE, getOAuthAuthorizationServerURL, getOAuthWellKnownURL } from "@main/config/server";
import { generatePKCE } from "@main/oauth2/pkce";
import RedirectHandler from "@main/oauth2/redirect-handler";
import { logger } from "@main/utils/logger";
import type { LinkErrorCode } from "@shared/auth";
import { net, shell } from "electron";
import { randomBytes } from "node:crypto";

const log = logger("oauth2");

export interface TokenResponse {
    token: string;
    refreshToken: string;
    expiresIn: number;
    // What the refresh token was granted for. A renewal can't ask for more (RFC 6749 6).
    scope: string;
}

// A Steam sign-in has no refresh token: it renews by exchanging a new ticket, so the login follows the Steam session.
export type AccessTokenResponse = Omit<TokenResponse, "refreshToken" | "scope">;

/**
 * Carries enough detail for the session owner to decide between retrying and dropping the stored credentials.
 * Everything here is safe to log. `rejected` is the token endpoint turning a request down for a reason other than
 * invalid_grant, which a server can also send for a refresh token it has already rotated away. The Steam kinds:
 * Steam can't give a ticket, the server has Steam sign-in turned off, the server refused the ticket, the Steam
 * account is banned or doesn't own the game, or the server can't reach Steam's Web API. `invalid_token` is a
 * Bearer token the server no longer accepts (RFC 6750).
 */
export type TokenErrorKind =
    | "network"
    | "server"
    | "invalid_grant"
    | "invalid_token"
    | "rejected"
    | "protocol"
    | "steam_unavailable"
    | "steam_disabled"
    | "steam_rejected"
    | "steam_banned"
    | "steam_not_owned"
    | "steam_api_unavailable";

export class TokenRequestError extends Error {
    readonly kind: TokenErrorKind;
    // The OAuth error code, when the server sent one.
    readonly code?: string;

    constructor(kind: TokenErrorKind, message: string, code?: string) {
        super(message);
        this.name = "TokenRequestError";
        this.kind = kind;
        this.code = code;
    }
}

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function isOnAuthorizationServer(url: string): boolean {
    try {
        return new URL(url).origin === getOAuthAuthorizationServerURL();
    } catch {
        return false;
    }
}

async function request(url: string, init?: RequestInit): Promise<Response> {
    try {
        return await net.fetch(url, init);
    } catch (error) {
        throw new TokenRequestError("network", `Could not reach ${url}: ${describeError(error)}`);
    }
}

async function readJson(response: Response): Promise<unknown> {
    try {
        return await response.json();
    } catch {
        throw new TokenRequestError("protocol", "Response body is not valid JSON");
    }
}

/**
 * The optional fields are what a server offers beyond the basic flows. The client uses each only when the
 * server advertises it, so it works with servers from before and after the Tachyon spec described them.
 */
export interface AuthorizationServerMetadata {
    authorizationEndpoint: string;
    tokenEndpoint: string;
    userinfoEndpoint?: string;
    accountLinkEndpoint?: string;
    // The identity a Steam ticket must be issued for.
    steamTicketIdentity?: string;
    scopesSupported?: string[];
}

// An endpoint we'd send a token to, so one off the authorization server is never used. Signing in doesn't need it,
// so that only turns off what does.
function optionalEndpoint(value: unknown): string | undefined {
    if (typeof value !== "string" || !value) return undefined;
    if (!isOnAuthorizationServer(value)) {
        log.warn(`Ignoring the OAuth2 endpoint ${value}, which does not belong to the authorization server`);
        return undefined;
    }
    return value;
}

//TODO cache this response according to HTTP cache headers returned from server
export async function fetchAuthorizationServerMetadata(): Promise<AuthorizationServerMetadata> {
    const response = await request(getOAuthWellKnownURL());
    if (!response.ok) {
        throw new TokenRequestError(response.status >= 500 ? "server" : "protocol", `Failed to fetch OAuth2 authorization server metadata: ${response.status} ${response.statusText}`);
    }

    const body = (await readJson(response)) as Record<string, unknown>;
    const { authorization_endpoint, token_endpoint, issuer, userinfo_endpoint, tachyon_account_link_endpoint, tachyon_steam_ticket_identity, scopes_supported } = body;

    if (typeof authorization_endpoint !== "string" || typeof token_endpoint !== "string" || typeof issuer !== "string") {
        throw new TokenRequestError("protocol", `Invalid OAuth2 authorization server metadata: ${JSON.stringify(body)}`);
    }

    if (issuer !== getOAuthAuthorizationServerURL()) {
        throw new TokenRequestError("protocol", `Invalid OAuth2 issuer: ${issuer} does not match expected ${getOAuthAuthorizationServerURL()}`);
    }

    // The metadata document decides where we send the user and where we post
    // secrets, so neither endpoint may point off the authorization server.
    if (!isOnAuthorizationServer(authorization_endpoint) || !isOnAuthorizationServer(token_endpoint)) {
        throw new TokenRequestError("protocol", "OAuth2 endpoints do not belong to the authorization server");
    }

    return {
        authorizationEndpoint: authorization_endpoint,
        tokenEndpoint: token_endpoint,
        userinfoEndpoint: optionalEndpoint(userinfo_endpoint),
        accountLinkEndpoint: optionalEndpoint(tachyon_account_link_endpoint),
        steamTicketIdentity: typeof tachyon_steam_ticket_identity === "string" && tachyon_steam_ticket_identity ? tachyon_steam_ticket_identity : undefined,
        scopesSupported: Array.isArray(scopes_supported) ? scopes_supported.filter((scope): scope is string => typeof scope === "string") : undefined,
    };
}

// A scope a server doesn't list may be refused outright, so the optional ones are asked for only when listed.
function withListedScopes(meta: AuthorizationServerMetadata, ...optional: string[]): string {
    return [OAUTH_SCOPE, ...optional.filter((scope) => meta.scopesSupported?.includes(scope))].join(" ");
}

// The browser sign-in keeps a refresh token, which needs offline_access on servers that know it.
export const signInScope = (meta: AuthorizationServerMetadata) => withListedScopes(meta, "offline_access");
// profile lets user info name the account.
export const steamScope = (meta: AuthorizationServerMetadata) => withListedScopes(meta, "profile");
// The account being linked is only needed for the link, so no offline_access and no refresh token.
export const linkScope = (meta: AuthorizationServerMetadata) => withListedScopes(meta, "profile");

// Careful with shell.openExternal. https://benjamin-altpeter.de/shell-openexternal-dangers/
function openInBrowser(url: string) {
    if (!["https:", "http:"].includes(new URL(url).protocol)) return;
    if (!isOnAuthorizationServer(url)) return;
    shell.openExternal(url);
}

async function requestToken(tokenEndpoint: string, params: Record<string, string>): Promise<unknown> {
    // RFC 6749 4.1.3: these go in a form-encoded body. In the query string they
    // end up in the server's access logs and in ours.
    const response = await request(tokenEndpoint, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(params),
    });

    if (!response.ok) throw await tokenError(response);

    return readJson(response);
}

async function tokenError(response: Response): Promise<TokenRequestError> {
    const body = await response.text().catch(() => "");
    let code: unknown;
    let description: unknown;

    try {
        const parsed = JSON.parse(body);
        code = parsed?.error;
        description = parsed?.error_description;
    } catch {
        // Not every failure comes back as the JSON the spec asks for.
    }

    const detail = [code, description].filter(Boolean).join(": ") || response.statusText;

    const errorCode = typeof code === "string" ? code : undefined;
    if (response.status >= 500 || response.status === 429) {
        return new TokenRequestError("server", `Token endpoint failed (${response.status}): ${detail}`, errorCode);
    }
    if (code === "invalid_grant") {
        return new TokenRequestError("invalid_grant", `Token rejected: ${detail}`, errorCode);
    }

    return new TokenRequestError("rejected", `Token request rejected (${response.status}): ${detail}`, errorCode);
}

function parseAccessToken(body: unknown): AccessTokenResponse {
    const { access_token, expires_in } = (body ?? {}) as Record<string, unknown>;

    if (typeof access_token !== "string" || !access_token) {
        throw new TokenRequestError("protocol", "Token response has no access_token");
    }

    if (typeof expires_in !== "number" || !Number.isFinite(expires_in) || expires_in <= 0) {
        throw new TokenRequestError("protocol", `Token response has an unusable expires_in: ${String(expires_in)}`);
    }

    return { token: access_token, expiresIn: expires_in };
}

function parseTokenResponse(body: unknown, requestedScope: string, currentRefreshToken?: string): TokenResponse {
    const { token, expiresIn } = parseAccessToken(body);
    const { refresh_token, scope } = (body ?? {}) as Record<string, unknown>;

    const refreshToken = typeof refresh_token === "string" && refresh_token ? refresh_token : currentRefreshToken;
    if (!refreshToken) {
        throw new TokenRequestError("protocol", "Token response has no refresh_token");
    }

    // RFC 6749 5.1: a server that leaves the scope out granted what was asked for.
    return { token, refreshToken, expiresIn, scope: typeof scope === "string" && scope ? scope : requestedScope };
}

/**
 * The browser sign-in. `link` signs in to an account only to link it to the Steam one: it asks for no refresh
 * token, and drops one if a server sends it anyway. Aborting it stops waiting for the browser.
 */
export async function authenticate(): Promise<TokenResponse>;
export async function authenticate(mode: "link", signal?: AbortSignal): Promise<AccessTokenResponse>;
export async function authenticate(mode?: "link", signal?: AbortSignal): Promise<TokenResponse | AccessTokenResponse> {
    const meta = await fetchAuthorizationServerMetadata();
    const scope = mode === "link" ? linkScope(meta) : signInScope(meta);
    const body = await authorizationCodeFlow(meta, scope, signal);
    if (mode !== "link") return parseTokenResponse(body, scope);

    if (typeof (body as Record<string, unknown> | null)?.refresh_token === "string") {
        log.debug("The sign-in for linking came with a refresh token, which is dropped");
    }
    return parseAccessToken(body);
}

async function authorizationCodeFlow({ authorizationEndpoint, tokenEndpoint }: AuthorizationServerMetadata, scope: string, signal?: AbortSignal): Promise<unknown> {
    const [code_verifier, code_challenge] = generatePKCE();
    const state = randomBytes(16).toString("base64url");
    const redirectHandler = new RedirectHandler(state);
    const stopWaiting = () => redirectHandler.close();

    try {
        const redirect_uri = await redirectHandler.start();
        signal?.throwIfAborted();
        signal?.addEventListener("abort", stopWaiting);

        const authorizationUrl = new URL(authorizationEndpoint);
        authorizationUrl.search = new URLSearchParams({
            client_id: OAUTH_CLIENT_ID,
            scope,
            response_type: "code",
            redirect_uri,
            code_challenge,
            code_challenge_method: "S256",
            state,
        }).toString();

        openInBrowser(authorizationUrl.toString());

        const callbackUrl = await redirectHandler.waitForCallback();
        const code = callbackUrl.searchParams.get("code");

        if (!code) {
            const denied = callbackUrl.searchParams.get("error");
            throw new TokenRequestError("protocol", denied ? `Authorization failed: ${denied}` : "Callback URL has no authorization code", denied ?? undefined);
        }

        log.debug("Exchanging authorization code for tokens");

        return await requestToken(tokenEndpoint, {
            grant_type: "authorization_code",
            client_id: OAUTH_CLIENT_ID,
            scope,
            code,
            code_verifier,
            redirect_uri,
        });
    } finally {
        signal?.removeEventListener("abort", stopWaiting);
        redirectHandler.close();
    }
}

/**
 * `scope` is what the refresh token was granted for. It is sent even though RFC 6749 lets it be left out, since
 * Teiserver takes that to mean every scope the client may have, and refuses any the token wasn't granted.
 */
export async function renewAccessToken(refreshToken: string, scope = OAUTH_SCOPE): Promise<TokenResponse> {
    const meta = await fetchAuthorizationServerMetadata();

    log.debug("Renewing access token");

    const body = await requestToken(meta.tokenEndpoint, {
        grant_type: "refresh_token",
        client_id: OAUTH_CLIENT_ID,
        scope,
        refresh_token: refreshToken,
    });

    // A server is allowed to keep the current refresh token rather than rotate it. A new one has the same scope.
    return { ...parseTokenResponse(body, scope, refreshToken), scope };
}

// The Tachyon extension codes for the Steam exchange. Standard codes keep their RFC meaning.
const steamExchangeErrors: Record<string, TokenErrorKind> = {
    // Without an API key the server has no Steam sign-in at all, which is also how it is turned off.
    unsupported_grant_type: "steam_disabled",
    invalid_request: "steam_rejected",
    tachyon_steam_account_banned: "steam_banned",
    tachyon_game_not_owned: "steam_not_owned",
    tachyon_steam_unavailable: "steam_api_unavailable",
};

/**
 * The token exchange for a Steam Web API ticket (RFC 8693, the Tachyon spec's flow for native clients). The
 * server checks the ticket with Steam, and creates the account on the first exchange. Only the error code is
 * read, never the description, which is for people.
 */
export async function exchangeSteamTicket(meta: AuthorizationServerMetadata, ticketHex: string): Promise<AccessTokenResponse> {
    log.debug("Exchanging a Steam ticket for an access token");

    try {
        const body = await requestToken(meta.tokenEndpoint, {
            grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
            client_id: OAUTH_CLIENT_ID,
            scope: steamScope(meta),
            subject_token_type: "urn:tachyon:oauth:token-type:steam_session_ticket",
            subject_token: ticketHex,
            requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
        });
        // A server from before Steam sign-in stopped issuing refresh tokens still sends one. It is never used.
        if (typeof (body as Record<string, unknown> | null)?.refresh_token === "string") {
            log.debug("The Steam exchange came with a refresh token, which is ignored");
        }
        return parseAccessToken(body);
    } catch (error) {
        if (!(error instanceof TokenRequestError) || (error.kind !== "rejected" && error.kind !== "server")) throw error;
        const kind = error.code ? steamExchangeErrors[error.code] : undefined;
        if (kind) throw new TokenRequestError(kind, error.message, error.code);

        throw error;
    }
}

// RFC 6750 3: a Bearer error is named in WWW-Authenticate, and the body may be empty.
function bearerError(response: Response): string | undefined {
    return /error="([^"]+)"/.exec(response.headers.get("www-authenticate") ?? "")?.[1];
}

function bearer(token: string): Record<string, string> {
    return { authorization: `Bearer ${token}` };
}

export interface UserInfo {
    sub: string;
    preferredUsername?: string;
}

/**
 * Who a token belongs to (OpenID Connect UserInfo, which the Tachyon spec uses). `preferredUsername` comes only
 * with the `profile` scope.
 */
export async function fetchUserInfo(meta: AuthorizationServerMetadata, token: string): Promise<UserInfo> {
    if (!meta.userinfoEndpoint) throw new TokenRequestError("protocol", "The server has no user info endpoint");

    const response = await request(meta.userinfoEndpoint, { headers: bearer(token) });
    if (response.status === 401) {
        throw new TokenRequestError("invalid_token", `User info refused the token: ${bearerError(response) ?? response.statusText}`, bearerError(response));
    }
    if (!response.ok) throw await tokenError(response);

    const { sub, preferred_username } = ((await readJson(response)) ?? {}) as Record<string, unknown>;
    if (typeof sub !== "string" || !sub) throw new TokenRequestError("protocol", "User info has no sub");

    return { sub, preferredUsername: typeof preferred_username === "string" && preferred_username ? preferred_username : undefined };
}

// `invalid-token` is the Steam session's token, which the caller renews and retries; the rest go to the player.
export type AccountLinkFailure = LinkErrorCode | "invalid-token";

export class AccountLinkError extends Error {
    readonly code: AccountLinkFailure;

    constructor(code: AccountLinkFailure, message: string) {
        super(message);
        this.name = "AccountLinkError";
        this.code = code;
    }
}

const linkErrors: Record<string, LinkErrorCode> = {
    tachyon_invalid_link_token: "invalid-link-token",
    tachyon_same_account: "same-account",
    tachyon_account_already_linked: "already-linked",
    tachyon_link_refused: "refused",
    temporarily_unavailable: "unavailable",
};

/**
 * Asks the server to make the Steam session's account and the linked account one (the Tachyon spec's account
 * linking). On success the server revokes every token of both, so the caller has to sign in again.
 */
export async function requestAccountLink(meta: AuthorizationServerMetadata, steamToken: string, linkToken: string): Promise<void> {
    if (!meta.accountLinkEndpoint) throw new AccountLinkError("not-supported", "The server has no account link endpoint");

    let response: Response;
    try {
        response = await request(meta.accountLinkEndpoint, {
            method: "POST",
            headers: { ...bearer(steamToken), "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ link_token: linkToken }),
        });
    } catch (error) {
        throw new AccountLinkError("unavailable", describeError(error));
    }
    // As for token revocation (RFC 7009 2.2), the status says it all and the body is ignored.
    if (response.ok) return;

    if (response.status === 401) {
        throw new AccountLinkError("invalid-token", `The link refused the Steam session's token: ${bearerError(response) ?? response.statusText}`);
    }

    const error = await tokenError(response);
    const code = error.code ? linkErrors[error.code] : undefined;
    throw new AccountLinkError(code ?? (response.status >= 500 ? "unavailable" : "error"), error.message);
}
