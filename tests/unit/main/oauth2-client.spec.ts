// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

/* eslint-disable @typescript-eslint/no-explicit-any */

import { describe, it, expect, vi, beforeEach } from "vitest";

const SERVER = "https://lobby.example.com";
const WELL_KNOWN = `${SERVER}/.well-known/oauth-authorization-server`;
const TOKEN_ENDPOINT = `${SERVER}/oauth/token`;
const REDIRECT_URI = "http://127.0.0.1:12345/oauth2callback";

const redirect = vi.hoisted(() => ({
    start: vi.fn(),
    waitForCallback: vi.fn(),
    close: vi.fn(),
    expectedState: undefined as string | undefined,
}));

const openExternal = vi.hoisted(() => vi.fn());

vi.mock("electron", () => ({ net: { fetch: (...args: Parameters<typeof fetch>) => fetch(...args) }, shell: { openExternal } }));

vi.mock("@main/config/server", () => ({
    OAUTH_CLIENT_ID: "generic_lobby",
    OAUTH_SCOPE: "tachyon.lobby",
    getOAuthAuthorizationServerURL: () => SERVER,
    getOAuthWellKnownURL: () => WELL_KNOWN,
}));

vi.mock("@main/oauth2/redirect-handler", () => ({
    default: class {
        constructor(expectedState: string) {
            redirect.expectedState = expectedState;
        }
        start = redirect.start;
        waitForCallback = redirect.waitForCallback;
        close = redirect.close;
    },
}));

import {
    AccountLinkError,
    authenticate,
    type AuthorizationServerMetadata,
    exchangeSteamTicket,
    fetchAuthorizationServerMetadata,
    fetchUserInfo,
    renewAccessToken,
    requestAccountLink,
    TokenRequestError,
} from "@main/oauth2/oauth2";

const metadata = {
    issuer: SERVER,
    authorization_endpoint: `${SERVER}/oauth/authorize`,
    token_endpoint: TOKEN_ENDPOINT,
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const text = (body: string, status = 200) => new Response(body, { status });

const tokens = { access_token: "access-1", refresh_token: "refresh-1", expires_in: 1800 };

let fetchMock: any;

function respondWith(...responses: (Response | Error)[]) {
    for (const response of responses) {
        if (response instanceof Error) {
            fetchMock.mockRejectedValueOnce(response);
        } else {
            fetchMock.mockResolvedValueOnce(response);
        }
    }
}

function tokenRequestBody(): URLSearchParams {
    const call = fetchMock.mock.calls.find(([url]: [string]) => url === TOKEN_ENDPOINT);
    expect(call).toBeDefined();

    return call[1].body as URLSearchParams;
}

async function kindOfThrown(run: () => Promise<unknown>): Promise<string> {
    try {
        await run();
    } catch (error) {
        expect(error).toBeInstanceOf(TokenRequestError);

        return (error as TokenRequestError).kind;
    }

    throw new Error("expected the call to throw");
}

beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    redirect.start.mockResolvedValue(REDIRECT_URI);
    redirect.waitForCallback.mockResolvedValue(new URL(`${REDIRECT_URI}?code=auth-code`));
    redirect.waitForCallback.mockClear();
    redirect.close.mockReset();
});

describe("authorization server metadata", () => {
    it("rejects an issuer that is not the configured server", async () => {
        respondWith(json({ ...metadata, issuer: "https://elsewhere.example.com" }));

        expect(await kindOfThrown(() => renewAccessToken("refresh-0"))).toBe("protocol");
    });

    it("rejects endpoints that live off the authorization server", async () => {
        respondWith(json({ ...metadata, token_endpoint: "https://lobby.example.com.evil.test/oauth/token" }));

        expect(await kindOfThrown(() => renewAccessToken("refresh-0"))).toBe("protocol");
    });

    it("treats a server error as transient", async () => {
        respondWith(text("upstream down", 502));

        expect(await kindOfThrown(() => renewAccessToken("refresh-0"))).toBe("server");
    });

    it("rejects a body that is not JSON", async () => {
        respondWith(text("<html>nope</html>"));

        expect(await kindOfThrown(() => renewAccessToken("refresh-0"))).toBe("protocol");
    });

    it("reports an unreachable server as a network failure", async () => {
        respondWith(new TypeError("fetch failed"));

        expect(await kindOfThrown(() => renewAccessToken("refresh-0"))).toBe("network");
    });
});

describe("token requests", () => {
    it("sends the refresh grant as a form encoded body, not a query string", async () => {
        respondWith(json(metadata), json(tokens));

        await renewAccessToken("refresh-0");

        const [url, init] = fetchMock.mock.calls[1];
        expect(url).toBe(TOKEN_ENDPOINT);
        expect(url).not.toContain("?");
        expect(init.method).toBe("POST");
        expect(init.headers["content-type"]).toBe("application/x-www-form-urlencoded");

        const body = tokenRequestBody();
        expect(body.get("grant_type")).toBe("refresh_token");
        expect(body.get("refresh_token")).toBe("refresh-0");
        expect(body.get("client_id")).toBe("generic_lobby");
        expect(body.get("scope")).toBe("tachyon.lobby");
    });

    it("sends the code exchange as a form encoded body carrying the verifier", async () => {
        respondWith(json(metadata), json(tokens));

        await authenticate();

        const [url, init] = fetchMock.mock.calls[1];
        expect(url).toBe(TOKEN_ENDPOINT);
        expect(url).not.toContain("?");

        const body = tokenRequestBody();
        expect(body.get("grant_type")).toBe("authorization_code");
        expect(body.get("code")).toBe("auth-code");
        expect(body.get("redirect_uri")).toBe(REDIRECT_URI);
        expect(body.get("code_verifier")).toBeTruthy();
        expect(init.headers["content-type"]).toBe("application/x-www-form-urlencoded");
    });
});

describe("token error classification", () => {
    it("marks a rejected grant so the session can be dropped", async () => {
        respondWith(json(metadata), json({ error: "invalid_grant", error_description: "token revoked" }, 400));

        const kind = await kindOfThrown(() => renewAccessToken("refresh-0"));
        expect(kind).toBe("invalid_grant");
    });

    it("includes the server description in the message", async () => {
        respondWith(json(metadata), json({ error: "invalid_grant", error_description: "token revoked" }, 400));

        await expect(renewAccessToken("refresh-0")).rejects.toThrow(/token revoked/);
    });

    it("marks a 500 from the token endpoint as transient", async () => {
        respondWith(json(metadata), json({ error: "server_error" }, 500));

        expect(await kindOfThrown(() => renewAccessToken("refresh-0"))).toBe("server");
    });

    it("marks other rejections by the token endpoint as rejected", async () => {
        respondWith(json(metadata), json({ error: "invalid_request", error_description: "invalid request" }, 400));

        expect(await kindOfThrown(() => renewAccessToken("refresh-0"))).toBe("rejected");
    });

    // Being turned away for asking too often says nothing about the token.
    it("marks a rate limited request as transient", async () => {
        respondWith(json(metadata), json({ error: "slow_down" }, 429));

        expect(await kindOfThrown(() => renewAccessToken("refresh-0"))).toBe("server");
    });

    it("copes with an error body that is not JSON", async () => {
        respondWith(json(metadata), new Response("gateway timeout", { status: 504, statusText: "Gateway Timeout" }));

        expect(await kindOfThrown(() => renewAccessToken("refresh-0"))).toBe("server");
    });
});

describe("token response validation", () => {
    it("keeps the current refresh token when the server does not rotate it", async () => {
        respondWith(json(metadata), json({ access_token: "access-1", expires_in: 1800 }));

        await expect(renewAccessToken("refresh-0")).resolves.toEqual({
            token: "access-1",
            refreshToken: "refresh-0",
            expiresIn: 1800,
            scope: "tachyon.lobby",
        });
    });

    it("rejects a response with no access token", async () => {
        respondWith(json(metadata), json({ refresh_token: "refresh-1", expires_in: 1800 }));

        expect(await kindOfThrown(() => renewAccessToken("refresh-0"))).toBe("protocol");
    });

    it("rejects a lifetime it cannot schedule against", async () => {
        respondWith(json(metadata), json({ access_token: "access-1", expires_in: null }));

        expect(await kindOfThrown(() => renewAccessToken("refresh-0"))).toBe("protocol");
    });

    it("requires a refresh token on a first sign in", async () => {
        respondWith(json(metadata), json({ access_token: "access-1", expires_in: 1800 }));

        expect(await kindOfThrown(() => authenticate())).toBe("protocol");
    });
});

describe("interactive sign in", () => {
    it("reports a denied consent screen", async () => {
        respondWith(json(metadata));
        redirect.waitForCallback.mockResolvedValue(new URL(`${REDIRECT_URI}?error=access_denied`));

        await expect(authenticate()).rejects.toThrow(/access_denied/);
    });

    it("closes the loopback server even when the exchange fails", async () => {
        respondWith(json(metadata), json({ error: "invalid_request" }, 400));

        await expect(authenticate()).rejects.toThrow();
        expect(redirect.close).toHaveBeenCalled();
    });

    // The redirect handler only accepts callbacks carrying the state the authorization request sent.
    it("sends the state the redirect handler expects, fresh for each sign in", async () => {
        respondWith(json(metadata), json(tokens), json(metadata), json(tokens));

        const sentState = async () => {
            await authenticate();
            const authorizationUrl = new URL(openExternal.mock.lastCall![0]);
            expect(authorizationUrl.searchParams.get("state")).toBe(redirect.expectedState);
            return redirect.expectedState;
        };

        const first = await sentState();
        const second = await sentState();

        expect(first).toBeTruthy();
        expect(second).not.toBe(first);
    });
});

const steamMeta = (extra: Partial<AuthorizationServerMetadata> = {}): AuthorizationServerMetadata => ({
    authorizationEndpoint: `${SERVER}/oauth/authorize`,
    tokenEndpoint: TOKEN_ENDPOINT,
    ...extra,
});

describe("Steam ticket exchange", () => {
    it("sends the token exchange grant with the ticket as a form encoded body", async () => {
        respondWith(json({ access_token: "access-1", expires_in: 1800, token_type: "Bearer" }));

        await expect(exchangeSteamTicket(steamMeta(), "ab12cd")).resolves.toEqual({ token: "access-1", expiresIn: 1800 });

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe(TOKEN_ENDPOINT);
        expect(init.method).toBe("POST");
        const body = tokenRequestBody();
        expect(body.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:token-exchange");
        expect(body.get("subject_token_type")).toBe("urn:tachyon:oauth:token-type:steam_session_ticket");
        expect(body.get("subject_token")).toBe("ab12cd");
        expect(body.get("requested_token_type")).toBe("urn:ietf:params:oauth:token-type:access_token");
        expect(body.get("client_id")).toBe("generic_lobby");
        expect(body.get("scope")).toBe("tachyon.lobby");
    });

    it("asks for the profile scope when the server lists it", async () => {
        respondWith(json(tokens));

        await exchangeSteamTicket(steamMeta({ scopesSupported: ["tachyon.lobby", "profile", "offline_access"] }), "ab12cd");

        expect(tokenRequestBody().get("scope")).toBe("tachyon.lobby profile");
    });

    it("never hands on a refresh token a server still sends", async () => {
        respondWith(json(tokens));

        await expect(exchangeSteamTicket(steamMeta(), "ab12cd")).resolves.toEqual({ token: "access-1", expiresIn: 1800 });
    });

    it.each([
        [400, { error: "unsupported_grant_type" }, "steam_disabled"],
        [400, { error: "invalid_request", error_description: "invalid Steam session ticket" }, "steam_rejected"],
        [400, { error: "tachyon_steam_account_banned", error_description: "Steam account banned" }, "steam_banned"],
        [400, { error: "tachyon_game_not_owned" }, "steam_not_owned"],
        [503, { error: "tachyon_steam_unavailable" }, "steam_api_unavailable"],
        [503, { error: "temporarily_unavailable" }, "server"],
        [400, { error: "invalid_scope" }, "rejected"],
        [400, { error: "consent_required" }, "rejected"],
    ])("reads a %i %j as %s, by its code alone", async (status, body, kind) => {
        respondWith(json(body, status));

        expect(await kindOfThrown(() => exchangeSteamTicket(steamMeta(), "ab12cd"))).toBe(kind);
    });
});

describe("Tachyon metadata extensions", () => {
    it("reads the link endpoint, user info endpoint, ticket identity and scopes", async () => {
        respondWith(
            json({
                ...metadata,
                userinfo_endpoint: `${SERVER}/oauth/userinfo`,
                tachyon_account_link_endpoint: `${SERVER}/oauth2/link`,
                tachyon_steam_ticket_identity: "tachyon",
                scopes_supported: ["tachyon.lobby", "profile"],
            })
        );

        await expect(fetchAuthorizationServerMetadata()).resolves.toMatchObject({
            userinfoEndpoint: `${SERVER}/oauth/userinfo`,
            accountLinkEndpoint: `${SERVER}/oauth2/link`,
            steamTicketIdentity: "tachyon",
            scopesSupported: ["tachyon.lobby", "profile"],
        });
    });

    it("leaves out what a server from before them doesn't send", async () => {
        respondWith(json(metadata));

        const meta = await fetchAuthorizationServerMetadata();
        expect(meta.accountLinkEndpoint).toBeUndefined();
        expect(meta.steamTicketIdentity).toBeUndefined();
        expect(meta.scopesSupported).toBeUndefined();
    });

    // Signing in uses neither, so a bad one mustn't stop it.
    it.each([
        ["userinfo_endpoint", "userinfoEndpoint"],
        ["tachyon_account_link_endpoint", "accountLinkEndpoint"],
    ] as const)("ignores a %s off the authorization server, and still signs in", async (key, field) => {
        const listing = { ...metadata, [key]: "https://elsewhere.example.com/x" };
        respondWith(json(listing), json(listing), json(tokens));

        expect((await fetchAuthorizationServerMetadata())[field]).toBeUndefined();
        await expect(authenticate()).resolves.toMatchObject({ token: "access-1" });
    });
});

describe("offline_access", () => {
    const listing = { ...metadata, scopes_supported: ["tachyon.lobby", "profile", "offline_access"] };

    it("is asked for at sign in when the server lists it, and at renewal when it was granted", async () => {
        respondWith(json(listing), json(tokens));
        await expect(authenticate()).resolves.toMatchObject({ scope: "tachyon.lobby offline_access" });
        expect(new URL(openExternal.mock.lastCall![0]).searchParams.get("scope")).toBe("tachyon.lobby offline_access");
        expect(tokenRequestBody().get("scope")).toBe("tachyon.lobby offline_access");

        fetchMock.mockReset();
        respondWith(json(listing), json(tokens));
        await expect(renewAccessToken("refresh-0", "tachyon.lobby offline_access")).resolves.toMatchObject({ scope: "tachyon.lobby offline_access" });
        expect(tokenRequestBody().get("scope")).toBe("tachyon.lobby offline_access");
    });

    it("isn't asked for when renewing a token from before the server listed it", async () => {
        respondWith(json(listing), json(tokens));

        await expect(renewAccessToken("refresh-0")).resolves.toMatchObject({ scope: "tachyon.lobby" });

        expect(tokenRequestBody().get("scope")).toBe("tachyon.lobby");
    });

    it("keeps the scope the server says it granted over the one asked for", async () => {
        respondWith(json(listing), json({ ...tokens, scope: "tachyon.lobby" }));

        await expect(authenticate()).resolves.toMatchObject({ scope: "tachyon.lobby" });
    });

    it("doesn't open the browser for a sign-in cancelled before it got that far", async () => {
        respondWith(json(listing));
        openExternal.mockClear();

        await expect(authenticate("link", AbortSignal.abort())).rejects.toThrow();

        expect(openExternal).not.toHaveBeenCalled();
        expect(redirect.close).toHaveBeenCalled();
    });

    it("stops waiting for the browser when cancelled", async () => {
        respondWith(json(listing));
        redirect.waitForCallback.mockReturnValue(new Promise((_, reject) => redirect.close.mockImplementationOnce(() => reject(new Error("closed")))));
        const cancel = new AbortController();

        const waiting = authenticate("link", cancel.signal);
        await vi.waitFor(() => expect(redirect.waitForCallback).toHaveBeenCalled());
        cancel.abort();

        await expect(waiting).rejects.toThrow("closed");
    });

    it("is never asked for by the sign-in for linking, which needs no refresh token", async () => {
        respondWith(json(listing), json({ access_token: "link-1", expires_in: 600 }));

        await expect(authenticate("link")).resolves.toEqual({ token: "link-1", expiresIn: 600 });

        expect(new URL(openExternal.mock.lastCall![0]).searchParams.get("scope")).toBe("tachyon.lobby profile");
    });

    it("leaves profile out of the sign-in for linking when the server doesn't list it", async () => {
        respondWith(json({ ...metadata, scopes_supported: ["tachyon.lobby"] }), json({ access_token: "link-1", expires_in: 600 }));

        await authenticate("link");

        expect(new URL(openExternal.mock.lastCall![0]).searchParams.get("scope")).toBe("tachyon.lobby");
    });

    it("drops a refresh token the sign-in for linking still gets", async () => {
        respondWith(json(listing), json(tokens));

        await expect(authenticate("link")).resolves.toEqual({ token: "access-1", expiresIn: 1800 });
    });
});

describe("user info", () => {
    const meta = steamMeta({ userinfoEndpoint: `${SERVER}/oauth/userinfo` });

    it("sends the token as a Bearer and reads sub and preferred_username", async () => {
        respondWith(json({ sub: "656039", preferred_username: "Hectate", id: 656039 }));

        await expect(fetchUserInfo(meta, "access-1")).resolves.toEqual({ sub: "656039", preferredUsername: "Hectate" });

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe(`${SERVER}/oauth/userinfo`);
        expect(init.headers.authorization).toBe("Bearer access-1");
    });

    it("reads a 401 as an invalid token", async () => {
        respondWith(new Response("", { status: 401, headers: { "www-authenticate": 'Bearer error="invalid_token"' } }));

        expect(await kindOfThrown(() => fetchUserInfo(meta, "access-1"))).toBe("invalid_token");
    });

    it("needs a sub", async () => {
        respondWith(json({ preferred_username: "Hectate" }));

        expect(await kindOfThrown(() => fetchUserInfo(meta, "access-1"))).toBe("protocol");
    });
});

describe("account link request", () => {
    const meta = steamMeta({ accountLinkEndpoint: `${SERVER}/oauth2/link` });

    async function codeOf(run: () => Promise<unknown>): Promise<string> {
        try {
            await run();
        } catch (error) {
            expect(error).toBeInstanceOf(AccountLinkError);
            return (error as AccountLinkError).code;
        }
        throw new Error("expected the call to throw");
    }

    it("posts the link token as a form, with the Steam session's token as the Bearer", async () => {
        respondWith(text("anything at all", 200));

        await requestAccountLink(meta, "steam-a", "bar-b");

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe(`${SERVER}/oauth2/link`);
        expect(init.method).toBe("POST");
        expect(init.headers.authorization).toBe("Bearer steam-a");
        expect(init.headers["content-type"]).toBe("application/x-www-form-urlencoded");
        expect((init.body as URLSearchParams).get("link_token")).toBe("bar-b");
    });

    it("is not supported without the endpoint", async () => {
        expect(await codeOf(() => requestAccountLink(steamMeta(), "steam-a", "bar-b"))).toBe("not-supported");
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("reads a 401 named only in WWW-Authenticate as the Steam token's fault", async () => {
        respondWith(new Response("", { status: 401, headers: { "www-authenticate": 'Bearer realm="x", error="invalid_token"' } }));

        expect(await codeOf(() => requestAccountLink(meta, "steam-a", "bar-b"))).toBe("invalid-token");
    });

    it.each([
        [400, { error: "tachyon_invalid_link_token" }, "invalid-link-token"],
        [400, { error: "tachyon_same_account" }, "same-account"],
        [400, { error: "tachyon_account_already_linked" }, "already-linked"],
        [403, { error: "tachyon_link_refused", error_description: "cooldown" }, "refused"],
        [503, { error: "temporarily_unavailable" }, "unavailable"],
        [502, {}, "unavailable"],
        [400, { error: "invalid_request" }, "error"],
    ])("reads a %i %j as %s", async (status, body, code) => {
        respondWith(json(body, status));

        expect(await codeOf(() => requestAccountLink(meta, "steam-a", "bar-b"))).toBe(code);
    });

    it("reads an unreachable server as unavailable", async () => {
        respondWith(new TypeError("fetch failed"));

        expect(await codeOf(() => requestAccountLink(meta, "steam-a", "bar-b"))).toBe("unavailable");
    });
});
