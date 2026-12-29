<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div @contextmenu.prevent="onRightClick">
        <TeamParticipant :class="{ me: isMe, winner: isMe && winner }">
            <Flag class="flag" :countryCode="user.countryCode" />
            <div class="name">{{ name }}</div>
        </TeamParticipant>
        <ContextMenu v-if="!isMe" ref="menu" :model="actions" />
    </div>
</template>

<script lang="ts" setup>
import { computed, inject, ref, type Ref } from "vue";
import { useRouter } from "vue-router";
import { delay } from "$/jaz-ts-utils/delay";
import type { User } from "@main/model/user";
import TeamParticipant from "@renderer/components/battle/TeamParticipant.vue";
import ContextMenu from "@renderer/components/common/ContextMenu.vue";
import Flag from "@renderer/components/misc/Flag.vue";
import { useTypedI18n } from "@renderer/i18n";
import { db } from "@renderer/store/db";
import { me } from "@renderer/store/me.store";
import { chat } from "@renderer/store/chat.store";
import { useDexieLiveQueryWithDeps } from "@renderer/composables/useDexieLiveQuery";
import { reportUserIconClass, useReportUser } from "@renderer/composables/useReportUser";
import { usePartyInviteState } from "@renderer/composables/usePartyInviteState";
import { useBattleResults } from "@renderer/composables/useBattleResults";
import { useFriendMenuItem } from "@renderer/composables/useFriendMenuItem";
import type { MenuItem } from "primevue/menuitem";

const props = defineProps<{
    userId: string;
    name: string;
    winner?: boolean;
}>();

const { t } = useTypedI18n();
const router = useRouter();
const { openReportUser } = useReportUser();
const { close: closeResults } = useBattleResults();
const { maxMembersReached, userInParty, userInvited, inviteToParty } = usePartyInviteState(() => props.userId);

// Placeholder until the subscription fills db.users.
const liveUser = useDexieLiveQueryWithDeps([() => props.userId], () => db.users.get(props.userId));
const user = computed<User>(
    () =>
        liveUser.value ?? {
            userId: props.userId,
            username: props.name,
            displayName: props.name,
            clanId: null,
            partyId: null,
            countryCode: "??",
            status: "offline",
            battleRoomState: {},
        }
);

const isMe = computed(() => props.userId === me.userId);
const isOnline = computed(() => user.value.status !== "offline");

const menu = ref<InstanceType<typeof ContextMenu>>();
const friendMenuItem = useFriendMenuItem(() => props.userId);

const actions = computed(() => {
    const items: MenuItem[] = [
        { label: t("lobby.components.battle.playerParticipant.viewProfile"), command: viewProfile },
        { label: t("lobby.components.battle.playerParticipant.message"), command: messagePlayer },
    ];

    if (friendMenuItem.value) items.push(friendMenuItem.value);

    if (isOnline.value && !userInParty.value && !userInvited.value) {
        items.push(
            maxMembersReached.value
                ? { label: t("lobby.components.battle.battleResults.partyFull"), disabled: true }
                : { label: t("lobby.components.battle.battleResults.inviteToParty"), command: inviteToParty }
        );
    }

    items.push({
        label: t("lobby.components.user.reportUser.menuLabel"),
        icon: reportUserIconClass,
        command: () => openReportUser(user.value),
    });

    return items;
});

function onRightClick(event: MouseEvent) {
    if (isMe.value) return;
    menu.value?.show(event);
}

async function viewProfile() {
    closeResults();
    await router.push(`/profile/${props.userId}`);
}

const toggleMessages = inject<Ref<((open?: boolean, userId?: string) => void) | undefined>>("toggleMessages");
async function messagePlayer() {
    closeResults();
    chat.addNewUserChat(props.userId);
    if (toggleMessages?.value) {
        await delay(10); // needed because the v-click-away directive tells the messages popout to close on the same frame as this would otherwise tell it to open
        toggleMessages.value(true, props.userId);
    }
}
</script>

<style lang="scss" scoped>
.flag {
    width: 20px;
}
.name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.me {
    border-color: var(--line-emphasis);
    background: var(--surface-2);
    &.winner {
        border-color: color-mix(in srgb, var(--accent-primary) 50%, transparent);
        background: color-mix(in srgb, var(--accent-primary) 8%, transparent);
    }
}
</style>
