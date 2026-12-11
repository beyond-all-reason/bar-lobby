// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { t } from "@renderer/i18n";
import { formatBytes, type InsufficientSpace } from "@shared/disk-space";

function describe(shortfall: InsufficientSpace) {
    return t("lobby.logic.diskSpace.insufficientSpace", { path: shortfall.path, free: formatBytes(shortfall.freeBytes), needed: formatBytes(shortfall.neededBytes) });
}

export const diskSpaceLogic = { describe };
