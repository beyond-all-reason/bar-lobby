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
    account: { linkedOn: [] as string[], shown: false },
    server: "",
    markLinked: vi.fn(),
    markShown: vi.fn(),
}));

vi.mock("@main/utils/logger", () => ({ logger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }));
vi.mock("@main/config/server", () => ({ getLobbyServer: () => mocks.server }));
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
        isLinked: (server: string) => mocks.account.linkedOn.includes(server),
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
    mocks.account.linkedOn = [];
    mocks.server = "wss://one.example.com";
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

        expect(mocks.authenticate).toHaveBeenCalledWith("link", expect.any(AbortSignal));
    });

    it("can be started again at once after being cancelled in the browser", async () => {
        mocks.authenticate.mockImplementationOnce((_mode: string, signal: AbortSignal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("closed")))));
        const cancelled = codeOf(() => accountLinkService.begin());
        await vi.waitFor(() => expect(mocks.authenticate).toHaveBeenCalled());

        accountLinkService.cancel();
        const second = accountLinkService.begin();

        expect(await cancelled).toBe("cancelled");
        await expect(second).resolves.toEqual({ steamName: "Hectate", barName: "Hectate" });
        await expect(accountLinkService.confirm()).resolves.toBeUndefined();
    });

    it("keeps no BAR sign-in that finishes after being cancelled", async () => {
        let finish!: (value: unknown) => void;
        mocks.authenticate.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
        const cancelled = codeOf(() => accountLinkService.begin());
        await vi.waitFor(() => expect(mocks.authenticate).toHaveBeenCalled());

        accountLinkService.cancel();
        finish({ token: "bar-b", expiresIn: 600 });

        expect(await cancelled).toBe("cancelled");
        expect(await codeOf(() => accountLinkService.confirm())).toBe("invalid-link-token");
    });

    it("counts as linked only on the server it was linked on", async () => {
        mocks.account.linkedOn = ["wss://one.example.com"];
        await expect(accountLinkService.status()).resolves.toMatchObject({ linked: true });

        mocks.server = "wss://two.example.com";
        await expect(accountLinkService.status()).resolves.toMatchObject({ linked: false });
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
        expect(mocks.markLinked).toHaveBeenCalledWith("wss://one.example.com");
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

    it("sends the link once when confirmed again while it is being sent", async () => {
        let finish!: () => void;
        mocks.link.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
        await accountLinkService.begin();

        const first = accountLinkService.confirm();
        const second = accountLinkService.confirm();
        await vi.waitFor(() => expect(mocks.link).toHaveBeenCalled());
        finish();

        await expect(Promise.all([first, second])).resolves.toEqual([undefined, undefined]);
        expect(mocks.link).toHaveBeenCalledOnce();
        expect(mocks.discard).toHaveBeenCalledOnce();
    });

    it("doesn't open the browser when the Steam session has no usable token", async () => {
        mocks.getAccessToken.mockResolvedValue("");

        expect(await codeOf(() => accountLinkService.begin())).toBe("unavailable");
        expect(mocks.authenticate).not.toHaveBeenCalled();
    });

    it("fails as unavailable, not with an empty token, when the Steam token is lost during the BAR sign-in", async () => {
        mocks.getAccessToken.mockResolvedValueOnce("steam-a").mockResolvedValue("");

        expect(await codeOf(() => accountLinkService.begin())).toBe("unavailable");
        expect(mocks.userInfo).not.toHaveBeenCalledWith(expect.anything(), "");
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
