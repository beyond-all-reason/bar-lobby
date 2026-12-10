// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { isTachyonErrorForCommand } from "@renderer/api/tachyon";
import type { TranslationKey } from "@renderer/i18n";

const sendRequestErrorKeys: Record<string, TranslationKey> = {
    already_in_friendlist: "lobby.navbar.friends.notifications.errors.alreadyFriends",
    invalid_user: "lobby.navbar.friends.notifications.errors.invalidUser",
    outgoing_capacity_reached: "lobby.navbar.friends.notifications.errors.outgoingCapacityReached",
    incoming_capacity_reached: "lobby.navbar.friends.notifications.errors.incomingCapacityReached",
    internal_error: "lobby.navbar.friends.notifications.errors.internalError",
    unauthorized: "lobby.navbar.friends.notifications.errors.unauthorized",
    invalid_request: "lobby.navbar.friends.notifications.errors.invalidRequest",
    command_unimplemented: "lobby.navbar.friends.notifications.errors.commandUnimplemented",
};

export function friendSendRequestErrorKey(error: unknown): TranslationKey {
    const reason = isTachyonErrorForCommand(error, "friend/sendRequest") ? error.reason : undefined;
    return reason && reason in sendRequestErrorKeys ? sendRequestErrorKeys[reason] : "lobby.navbar.friends.notifications.errors.generic";
}
