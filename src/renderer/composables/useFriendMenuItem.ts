// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { computed, toValue, type MaybeRefOrGetter } from "vue";
import type { MenuItem } from "primevue/menuitem";
import { useTypedI18n } from "@renderer/i18n";
import { me } from "@renderer/store/me.store";
import { friendsLogic } from "@renderer/logic/me";
import { notificationsApi } from "@renderer/api/notifications";
import { isTachyonError } from "@renderer/api/tachyon";
import { friendSendRequestErrorKey } from "@renderer/utils/friend-request-error";

export function useFriendMenuItem(userId: MaybeRefOrGetter<string>) {
    const { t } = useTypedI18n();

    async function addFriend() {
        try {
            await friendsLogic.sendRequest(toValue(userId));
        } catch (error) {
            if (!isTachyonError(error)) {
                console.error("Failed to send friend request:", error);
            }

            notificationsApi.alert({ text: t(friendSendRequestErrorKey(error)), severity: "error" });
        }
    }

    async function acceptFriendRequest() {
        try {
            await friendsLogic.acceptRequest(toValue(userId));
        } catch (error) {
            if (!isTachyonError(error)) {
                console.error("Failed to accept friend request:", error);
            }

            notificationsApi.alert({ text: t("lobby.navbar.friends.notifications.errors.failedToAccept"), severity: "error" });
        }
    }

    return computed<MenuItem | undefined>(() => {
        const id = toValue(userId);
        if (me.incomingFriendRequestUserIds.has(id)) {
            return { label: t("lobby.components.battle.battleResults.acceptFriendRequest"), command: acceptFriendRequest };
        }
        if (!me.friendUserIds.has(id) && !me.outgoingFriendRequestUserIds.has(id)) {
            return { label: t("lobby.components.battle.playerParticipant.addFriend"), command: addFriend };
        }
        return undefined;
    });
}
