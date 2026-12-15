// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { configApi } from "@renderer/api/config";
import { configActions, configStore } from "@renderer/store/config.store";

export async function initConfigLogic() {
    if (configStore.isInitialized) {
        console.warn("Config store is already initialized, skipping initialization.");
        return;
    }

    configActions.set(await configApi.getConfig());
}
