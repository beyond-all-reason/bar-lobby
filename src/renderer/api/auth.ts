// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { AuthApi } from "@preload/preload";
import { ipcCall } from "@renderer/api/ipc-call";

// Not through ipcCall: the sign-in screen shows login failures as main sent them.
export const authApi = {
    login: (interactive?: boolean) => window.auth.login(interactive),
    logout: () => window.auth.logout(),
    hasCredentials: () => window.auth.hasCredentials(),
    getState: () => window.auth.getState(),
    getIdentity: () => window.auth.getIdentity(),
    onChanged: (handler: Parameters<AuthApi["onChanged"]>[0]) => window.auth.onChanged(handler),
};

export const accountLinkApi = {
    getStatus: () => ipcCall("auth:link:status", () => window.auth.getLinkStatus()),
    begin: () => ipcCall("auth:link:begin", () => window.auth.beginLink()),
    confirm: () => ipcCall("auth:link:confirm", () => window.auth.confirmLink()),
    cancel: () => ipcCall("auth:link:cancel", () => window.auth.cancelLink()),
    dismissPrompt: () => ipcCall("auth:link:dismissPrompt", () => window.auth.dismissLinkPrompt()),
};
