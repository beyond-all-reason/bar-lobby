// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

/* eslint-disable @typescript-eslint/no-explicit-any */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { LegalDocument } from "@shared/legal";

const settings = vi.hoisted(() => ({ devMode: true, loginAutomatically: true }));
const features = vi.hoisted(() => ({ steamApi: false }));

vi.mock("@renderer/store/settings.store", () => ({ settingsStore: settings }));
vi.mock("@renderer/store/infos.store", () => ({ infosStore: { features } }));
vi.mock("@renderer/router", () => ({ router: { push: vi.fn() } }));

vi.mock("@renderer/store/users.store", () => ({
    subsManager: {
        attach: vi.fn(),
        detach: vi.fn(),
        clearAllFromList: vi.fn(),
        setList: vi.fn(),
        getAllUsersSubscribed: vi.fn(() => []),
        onNewUsersAttached: { add: vi.fn() },
        onOldUsersDetached: { add: vi.fn() },
    },
}));

let onAuthChanged: ((state: { authenticated: boolean; reason?: string }) => void) | undefined;

const windowAuth = {
    login: vi.fn(),
    logout: vi.fn(),
    hasCredentials: vi.fn(),
    getState: vi.fn(),
    getIdentity: vi.fn(),
    onChanged: vi.fn((callback: (state: { authenticated: boolean; reason?: string }) => void) => {
        onAuthChanged = callback;
    }),
};

const emptyFriendList = { status: "success", data: { friends: [], outgoingPendingRequests: [], incomingPendingRequests: [] } };

beforeEach(() => {
    vi.clearAllMocks();
    onAuthChanged = undefined;
    settings.devMode = true;
    settings.loginAutomatically = true;
    features.steamApi = false;

    windowAuth.getState.mockResolvedValue({ authenticated: false });
    windowAuth.hasCredentials.mockResolvedValue(false);
    windowAuth.logout.mockResolvedValue(undefined);
    windowAuth.getIdentity.mockResolvedValue(undefined);

    Object.defineProperty(window, "auth", { value: windowAuth, writable: true, configurable: true });
    Object.defineProperty(window, "steam", {
        value: { getStatus: vi.fn().mockResolvedValue({ available: false, reason: "not_steam_edition" }) },
        writable: true,
        configurable: true,
    });
    Object.assign(window.tachyon as any, {
        isConnected: vi.fn().mockResolvedValue(false),
        connect: vi.fn().mockResolvedValue(undefined),
        disconnect: vi.fn().mockResolvedValue(undefined),
        requestStructured: vi.fn().mockResolvedValue(emptyFriendList),
        onConnected: vi.fn(),
        onDisconnected: vi.fn(),
    });
});

const unaccepted: LegalDocument = { id: "tos", version: "2", texts: { en: "Terms" } };

async function loadStores(documents: LegalDocument[] = []) {
    vi.resetModules();

    const { legalActions } = await import("@renderer/store/legal.store");
    legalActions.loaded(documents);

    const { me } = await import("@renderer/store/me.store");
    const { initMeLogic } = await import("@renderer/logic/me");
    const { connectionStore } = await import("@renderer/store/connection.store");
    const { connectionLogic, initConnectionLogic } = await import("@renderer/logic/connection");

    async function start() {
        await initConnectionLogic();
        await initMeLogic();
        await connectionLogic.restoreSession();
    }

    return { me, connectionStore, connectionLogic, start };
}

describe("renderer auth projection", () => {
    it("seeds from the main process rather than assuming signed out", async () => {
        windowAuth.getState.mockResolvedValue({ authenticated: true });

        const { connectionStore, start } = await loadStores();
        await start();

        expect(connectionStore.isAuthenticated).toBe(true);
    });

    // Identity comes off the durable side, so it is there before any socket is.
    it("shows who the stored credentials belong to while offline", async () => {
        windowAuth.getIdentity.mockResolvedValue({ userId: "42", username: "Cached", displayName: "Cached", countryCode: "" });
        windowAuth.getState.mockResolvedValue({ authenticated: false });

        const { me, connectionStore, start } = await loadStores();
        await start();

        expect(me.username).toBe("Cached");
        expect(me.userId).toBe("42");
        expect(connectionStore.isAuthenticated).toBe(false);
    });

    it("falls back to the defaults when nothing is stored yet", async () => {
        const { me, start } = await loadStores();
        await start();

        expect(me.username).toBe("Player");
        expect(me.userId).toBe("0");
    });

    it("follows a session loss the renderer did not ask for", async () => {
        windowAuth.getState.mockResolvedValue({ authenticated: true });

        const { connectionStore, start } = await loadStores();
        await start();

        onAuthChanged?.({ authenticated: false, reason: "expired" });

        expect(connectionStore.isAuthenticated).toBe(false);
    });

    it("restores without a browser and opens the socket", async () => {
        // A cold start has no session yet, so signing in has to happen before
        // the socket, and without a browser.
        const session = { authenticated: false };
        windowAuth.hasCredentials.mockResolvedValue(true);
        windowAuth.getState.mockImplementation(async () => ({ authenticated: session.authenticated }));
        windowAuth.login.mockImplementation(async () => {
            session.authenticated = true;

            return { steps: [] };
        });

        const { connectionStore, start } = await loadStores();
        await start();

        expect(windowAuth.login).toHaveBeenCalledWith(false);
        expect(window.tachyon.connect).toHaveBeenCalled();
        expect(connectionStore.isAuthenticated).toBe(true);
    });

    it("stays offline while a document is unaccepted, and restores the session once it is", async () => {
        const session = { authenticated: false };
        windowAuth.hasCredentials.mockResolvedValue(true);
        windowAuth.getState.mockImplementation(async () => ({ authenticated: session.authenticated }));
        windowAuth.login.mockImplementation(async () => {
            session.authenticated = true;
            return { steps: [] };
        });

        const { connectionLogic, start } = await loadStores([unaccepted]);
        await start();
        expect(windowAuth.login).not.toHaveBeenCalled();

        const { legalActions } = await import("@renderer/store/legal.store");
        legalActions.loaded([{ ...unaccepted, acceptedVersion: "2" }]);
        await connectionLogic.restoreSkippedSession();

        expect(windowAuth.login).toHaveBeenCalledWith(false);
        expect(window.tachyon.connect).toHaveBeenCalled();
    });

    it.each(["login", "goOnline"] as const)("asks for what is unaccepted before %s reaches the server", async (action) => {
        const { connectionLogic } = await loadStores([unaccepted]);
        const { legalLogic, OnlineDocumentsDeclinedError } = await import("@renderer/logic/legal");
        const { legalStore } = await import("@renderer/store/legal.store");

        const online = connectionLogic[action]();
        expect(legalStore.askingForOnline).toBe(true);
        legalLogic.declineForOnline();

        await expect(online).rejects.toBeInstanceOf(OnlineDocumentsDeclinedError);
        expect(windowAuth.login).not.toHaveBeenCalled();
        expect(window.tachyon.connect).not.toHaveBeenCalled();
    });

    it("does not touch the session outside dev mode", async () => {
        settings.devMode = false;
        windowAuth.hasCredentials.mockResolvedValue(true);

        const { start } = await loadStores();
        await start();

        expect(windowAuth.login).not.toHaveBeenCalled();
        expect(window.tachyon.connect).not.toHaveBeenCalled();
    });

    it("signs Steam players in outside dev mode too, once they have accepted the documents", async () => {
        settings.devMode = false;
        features.steamApi = true;
        windowAuth.hasCredentials.mockResolvedValue(true);
        windowAuth.login.mockResolvedValue({ steps: [] });

        await (await loadStores([unaccepted])).start();
        expect(windowAuth.login).not.toHaveBeenCalled();

        await (await loadStores([{ ...unaccepted, acceptedVersion: "2" }])).start();
        expect(windowAuth.login).toHaveBeenCalledWith(false);
    });

    it("honours the automatic login setting", async () => {
        settings.loginAutomatically = false;
        windowAuth.hasCredentials.mockResolvedValue(true);

        const { start } = await loadStores();
        await start();

        expect(windowAuth.login).not.toHaveBeenCalled();
    });

    // Only main can tell a rejected refresh token from an unreachable server, and
    // it already destroys the account in the first case. Signing out from here too
    // threw away working credentials whenever the network was slower than the app.
    it("keeps the credentials when the socket refuses the connection", async () => {
        windowAuth.hasCredentials.mockResolvedValue(true);
        windowAuth.getState.mockResolvedValue({ authenticated: true });
        (window.tachyon.connect as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("unauthorized_client"));

        const { connectionStore, start } = await loadStores();
        await expect(start()).resolves.toBeUndefined();

        expect(windowAuth.logout).not.toHaveBeenCalled();
        expect(connectionStore.isAuthenticated).toBe(true);
    });

    // A laptop that woke up before its wifi did. Main keeps the session for a
    // transient failure, so nothing here may throw it away either.
    it("keeps the credentials when the network is not up yet", async () => {
        windowAuth.hasCredentials.mockResolvedValue(true);
        windowAuth.getState.mockResolvedValue({ authenticated: true });
        windowAuth.login.mockRejectedValue(new Error("network"));

        const { start } = await loadStores();
        await expect(start()).resolves.toBeUndefined();

        expect(windowAuth.logout).not.toHaveBeenCalled();
    });

    // Going online has to run through connect(), the only thing that records a
    // failed attempt, which is what the server status shows.
    it("records a refused connection where the status can show it", async () => {
        windowAuth.hasCredentials.mockResolvedValue(false);
        windowAuth.getState.mockResolvedValue({ authenticated: true });

        const { connectionStore, connectionLogic, start } = await loadStores();
        await start();

        (window.tachyon.connect as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("unauthorized_client"));
        await expect(connectionLogic.goOnline()).rejects.toThrow();

        expect(connectionStore.error).toBeDefined();
    });

    it("stays offline when the stored credentials are refused", async () => {
        windowAuth.hasCredentials.mockResolvedValue(true);
        windowAuth.login.mockRejectedValue(new Error("invalid_grant"));

        const { connectionStore, start } = await loadStores();
        await expect(start()).resolves.toBeUndefined();

        expect(connectionStore.isAuthenticated).toBe(false);
        expect(window.tachyon.connect).not.toHaveBeenCalled();
    });
});

// The sign-in screen shows the message of whatever login() or connect() throws.
describe("failure text the sign-in screen shows", () => {
    it("is the login error main sent back", async () => {
        const fromMain = new Error("Error invoking remote method 'auth:login': Error: invalid_grant");
        windowAuth.login.mockRejectedValue(fromMain);
        const { connectionLogic, start } = await loadStores();
        await start();

        await expect(connectionLogic.login()).rejects.toBe(fromMain);
    });

    it("is the connect error main sent back", async () => {
        windowAuth.getState.mockResolvedValue({ authenticated: true });
        const { connectionLogic, start } = await loadStores();
        await start();
        (window.tachyon.connect as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Error invoking remote method 'tachyon:connect': Error: refused"));

        await expect(connectionLogic.connect()).rejects.toThrow(/^Error invoking remote method 'tachyon:connect': Error: refused$/);
    });

    // Nothing shows this one but the fatal error screen, which prints the stack.
    it("is the logout error main sent back", async () => {
        const fromMain = new Error("Error invoking remote method 'auth:logout': Error: wipe failed");
        windowAuth.logout.mockRejectedValue(fromMain);
        const { connectionLogic, start } = await loadStores();
        await start();

        await expect(connectionLogic.logout()).rejects.toBe(fromMain);
    });
});

describe("startup connection", () => {
    it("fetches the friend list once for a restored session", async () => {
        const connected: Array<() => void> = [];
        const session = { authenticated: false };
        windowAuth.hasCredentials.mockResolvedValue(true);
        windowAuth.getState.mockImplementation(async () => ({ authenticated: session.authenticated }));
        windowAuth.login.mockImplementation(async () => {
            session.authenticated = true;

            return { steps: [] };
        });
        Object.assign(window.tachyon, {
            onConnected: vi.fn((handler: () => void) => void connected.push(handler)),
            connect: vi.fn(async () => connected.forEach((handler) => handler())),
        });
        const { start } = await loadStores();

        await start();

        const friendListRequests = vi.mocked(window.tachyon.requestStructured).mock.calls.filter(([commandId]) => commandId === "friend/list");
        expect(friendListRequests).toHaveLength(1);
    });

    // A renderer reload leaves main's socket open, and connecting to it again sends no connected event.
    it("fetches the friend list when the socket was already open", async () => {
        windowAuth.hasCredentials.mockResolvedValue(true);
        windowAuth.getState.mockResolvedValue({ authenticated: true });
        vi.mocked(window.tachyon.isConnected).mockResolvedValue(true);
        const { connectionStore, start } = await loadStores();

        await start();

        const friendListRequests = vi.mocked(window.tachyon.requestStructured).mock.calls.filter(([commandId]) => commandId === "friend/list");
        expect(friendListRequests).toHaveLength(1);
        expect(connectionStore.wantsConnection).toBe(true);
    });

    it("keeps a connection that opens while startup is still asking", async () => {
        const connected: Array<() => void> = [];
        let answer: (connected: boolean) => void = () => {};
        Object.assign(window.tachyon, {
            onConnected: vi.fn((handler: () => void) => void connected.push(handler)),
            isConnected: vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve))),
        });
        const { connectionStore, start } = await loadStores();

        const starting = start();
        await vi.waitFor(() => expect(connected).toHaveLength(1));
        connected.forEach((handler) => handler());
        answer(false);
        await starting;

        expect(connectionStore.isConnected).toBe(true);
        expect(connectionStore.wantsConnection).toBe(true);
    });
});
