// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { AuthBrowserLaunch } from "@main/services/auth.service";
import LoginView from "@renderer/views/index.vue";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loginMock, connectMock, logoutMock, pushMock, replaceMock, writeTextMock, unsubscribeMock, launchState } = vi.hoisted(() => ({
    loginMock: vi.fn(),
    connectMock: vi.fn(),
    logoutMock: vi.fn(),
    pushMock: vi.fn(),
    replaceMock: vi.fn(),
    writeTextMock: vi.fn(),
    unsubscribeMock: vi.fn(),
    launchState: { listener: undefined as ((launch: AuthBrowserLaunch | null) => void) | undefined },
}));

vi.mock("@renderer/i18n", () => ({ useTypedI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { logoFull: () => "logo.png" } }));
vi.mock("@renderer/store/connection.store", () => ({ connectionStore: { isAuthenticated: false } }));
vi.mock("@renderer/logic/connection", () => ({
    connectionLogic: {
        login: loginMock,
        connect: connectMock,
        logout: logoutMock,
    },
}));
vi.mock("@renderer/api/auth", () => ({
    authApi: {
        onBrowserLaunch: (handler: (launch: AuthBrowserLaunch | null) => void) => {
            launchState.listener = handler;
            return unsubscribeMock;
        },
    },
}));
vi.mock("vue-router", () => ({
    useRouter: () => ({
        currentRoute: { value: { query: {} } },
        push: pushMock,
        replace: replaceMock,
    }),
}));

describe("Login view browser fallback", () => {
    beforeEach(() => {
        loginMock.mockReset();
        connectMock.mockReset();
        logoutMock.mockReset();
        pushMock.mockReset();
        replaceMock.mockReset();
        writeTextMock.mockReset().mockResolvedValue(undefined);
        unsubscribeMock.mockReset();
        launchState.listener = undefined;
        Object.defineProperty(navigator, "clipboard", {
            value: { writeText: writeTextMock },
            configurable: true,
        });
    });

    it("immediately shows the manual URL and copy button when opening the browser fails", async () => {
        let finishLogin!: () => void;
        loginMock.mockImplementation(() => new Promise<void>((resolve) => (finishLogin = resolve)));
        connectMock.mockResolvedValue(undefined);

        const wrapper = mount(LoginView, { global: { stubs: { Loader: true } } });
        await wrapper.get(".login-button").trigger("click");

        launchState.listener?.({ url: "https://server4.beyondallreason.info/oauth/authorize?state=abc", browserOpenFailed: true });
        await flushPromises();

        expect(wrapper.get(".browser-fallback__message").text()).toBe("lobby.views.index.browserOpenFailed");
        expect((wrapper.get(".browser-fallback__input").element as HTMLInputElement).value).toBe("https://server4.beyondallreason.info/oauth/authorize?state=abc");

        await wrapper.get(".browser-fallback__copy").trigger("click");
        await flushPromises();

        expect(writeTextMock).toHaveBeenCalledWith("https://server4.beyondallreason.info/oauth/authorize?state=abc");
        expect(wrapper.get(".browser-fallback__copy").text()).toBe("lobby.views.index.linkCopied");

        finishLogin();
        await flushPromises();
        wrapper.unmount();
        expect(unsubscribeMock).toHaveBeenCalledOnce();
    });

    it("keeps the manual URL collapsed behind a toggle when opening the browser succeeds", async () => {
        loginMock.mockReturnValue(new Promise(() => {}));

        const wrapper = mount(LoginView, { global: { stubs: { Loader: true } } });
        await wrapper.get(".login-button").trigger("click");

        launchState.listener?.({ url: "https://server4.beyondallreason.info/oauth/authorize?state=xyz", browserOpenFailed: false });
        await flushPromises();

        expect(wrapper.find(".browser-fallback__input").exists()).toBe(false);
        await wrapper.get(".browser-fallback__toggle").trigger("click");
        await flushPromises();

        expect(wrapper.get(".browser-fallback__message").text()).toBe("lobby.views.index.openLinkManually");
        expect((wrapper.get(".browser-fallback__input").element as HTMLInputElement).value).toBe("https://server4.beyondallreason.info/oauth/authorize?state=xyz");
        wrapper.unmount();
    });
});
