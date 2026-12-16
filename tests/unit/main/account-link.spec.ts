// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

const { AccountLinkError, TokenRequestError } = vi.hoisted(() => {
    class AccountLinkError extends Error {
        constructor(
            readonly code: string,
            message: string
        ) {
            super(message);
        }
    }
    class TokenRequestError extends Error {
        constructor(
            readonly kind: string,
            message: string,
            readonly code?: string
        ) {
            super(message);
        }
    }

    return { AccountLinkError, TokenRequestError };
});

const LINKING = { authorizationEndpoint: "a", tokenEndpoint: "t", userinfoEndpoint: "u", accountLinkEndpoint: "l" };

const mocks = vi.hoisted(() => ({
    meta: {} as Record<string, unknown>,
    authenticate: vi.fn(),
    userInfo: vi.fn(),
    link: vi.fn(),
    hasSteamSession: vi.fn(),
    getAccessToken: vi.fn(),
    renewNow: vi.fn(),
    discard: vi.fn(),
    account: { linked: false, shown: false },
    markLinked: vi.fn(),
    markShown: vi.fn(),
}));

vi.mock("@main/utils/logger", () => ({ logger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }));
vi.mock("@main/typed-ipc", () => ({ ipcMain: { handle: vi.fn() } }));
vi.mock("@main/services/steam.service", () => ({ steamService: { getStatus: () => ({ available: true, personaName: "SteamPersona" }) } }));
vi.mock("@main/oauth2/oauth2", () => ({
    AccountLinkError,
    TokenRequestError,
    authenticate: mocks.authenticate,
    fetchAuthorizationServerMetadata: async () => mocks.meta,
    fetchUserInfo: mocks.userInfo,
    requestAccountLink: mocks.link,
}));
vi.mock("@main/services/auth.service", () => ({
    authService: {
        hasSteamSession: mocks.hasSteamSession,
        getAccessToken: mocks.getAccessToken,
        renewSteamSessionNow: mocks.renewNow,
        discardSteamSessionAfterLink: mocks.discard,
    },
}));
vi.mock("@main/services/account.service", () => ({
    accountService: {
        isLinked: () => mocks.account.linked,
        wasLinkPromptShown: () => mocks.account.shown,
        markLinked: mocks.markLinked,
        markLinkPromptShown: mocks.markShown,
    },
}));

import { accountLinkService } from "@main/services/account-link.service";

const users: Record<string, { sub: string; preferredUsername?: string }> = {
    "steam-a": { sub: "1", preferredUsername: "Hectate" },
    "bar-b": { sub: "2", preferredUsername: "Hectate" },
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    mocks.meta = { ...LINKING };
    mocks.account.linked = false;
    mocks.account.shown = false;
    mocks.hasSteamSession.mockReturnValue(true);
    mocks.getAccessToken.mockResolvedValue("steam-a");
    mocks.authenticate.mockResolvedValue({ token: "bar-b", expiresIn: 600 });
    mocks.userInfo.mockImplementation(async (_meta: unknown, token: string) => users[token]);
    mocks.link.mockResolvedValue(undefined);
    accountLinkService.cancel();
});

async function codeOf(run: () => Promise<unknown>) {
    try {
        await run();
    } catch (error) {
        return (error as InstanceType<typeof AccountLinkError>).code;
    }
    throw new Error("expected the call to throw");
}

describe("account linking", () => {
    it("signs in for linking without a refresh token, and names both accounts", async () => {
        await expect(accountLinkService.begin()).resolves.toEqual({ steamName: "Hectate", barName: "Hectate" });

        expect(mocks.authenticate).toHaveBeenCalledWith("link");
    });

    it("isn't offered by a server without the link endpoint", async () => {
        mocks.meta = { authorizationEndpoint: "a", tokenEndpoint: "t", userinfoEndpoint: "u" };

        expect(await codeOf(() => accountLinkService.begin())).toBe("not-supported");
        expect(mocks.authenticate).not.toHaveBeenCalled();
        await expect(accountLinkService.status()).resolves.toEqual({ supported: false, linked: false, offered: false });
    });

    it("stops before the request when both sign-ins are the same account", async () => {
        mocks.userInfo.mockResolvedValue({ sub: "1" });

        expect(await codeOf(() => accountLinkService.begin())).toBe("same-account");
        expect(await codeOf(() => accountLinkService.confirm())).toBe("invalid-link-token");
        expect(mocks.link).not.toHaveBeenCalled();
    });

    it("sends both tokens, then records the link and ends the Steam session", async () => {
        await accountLinkService.begin();
        await accountLinkService.confirm();

        expect(mocks.link).toHaveBeenCalledWith(LINKING, "steam-a", "bar-b");
        expect(mocks.markLinked).toHaveBeenCalled();
        expect(mocks.discard).toHaveBeenCalled();
        // The BAR token went with the link.
        expect(await codeOf(() => accountLinkService.confirm())).toBe("invalid-link-token");
    });

    it("doesn't send a BAR sign-in that has expired", async () => {
        vi.useFakeTimers();
        await accountLinkService.begin();
        vi.advanceTimersByTime(601 * 1000);

        expect(await codeOf(() => accountLinkService.confirm())).toBe("invalid-link-token");
        expect(mocks.link).not.toHaveBeenCalled();
    });

    it("renews the Steam token once when the link refuses it", async () => {
        mocks.link.mockRejectedValueOnce(new AccountLinkError("invalid-token", "revoked"));
        await accountLinkService.begin();

        await accountLinkService.confirm();

        expect(mocks.renewNow).toHaveBeenCalledOnce();
        expect(mocks.link).toHaveBeenCalledTimes(2);
        expect(mocks.discard).toHaveBeenCalled();
    });

    it("keeps the Steam session when the link fails, and the BAR sign-in when it may still be of use", async () => {
        mocks.link.mockRejectedValueOnce(new AccountLinkError("unavailable", "later")).mockRejectedValueOnce(new AccountLinkError("already-linked", "taken"));
        await accountLinkService.begin();

        expect(await codeOf(() => accountLinkService.confirm())).toBe("unavailable");
        expect(await codeOf(() => accountLinkService.confirm())).toBe("already-linked");
        expect(await codeOf(() => accountLinkService.confirm())).toBe("invalid-link-token");

        expect(mocks.discard).not.toHaveBeenCalled();
        expect(mocks.markLinked).not.toHaveBeenCalled();
    });
});
