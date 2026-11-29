// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { ipcCall } from "@renderer/api/ipc-call";

export const steamApi = {
    getStatus: () => ipcCall("steam:getStatus", () => window.steam.getStatus()),
    checkWebApiTicket: () => ipcCall("steam:checkWebApiTicket", () => window.steam.checkWebApiTicket()),
};
