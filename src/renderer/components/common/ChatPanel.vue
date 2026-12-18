<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="chat-panel flex-col gap-lg flex-grow fullheight">
        <div class="message-container flex-col flex-grow">
            <div class="messages">
                <div v-if="messages.length === 0" class="no-messages">{{ t("lobby.navbar.messages.noMessages") }}</div>
                <div v-else class="flex-col gap-sm">
                    <div
                        v-for="message in messages"
                        :key="messageKey(message)"
                        v-in-view.once="() => (message.seen = true)"
                        :class="['message', { fromMe: message.source.userId === me.userId }]"
                        @contextmenu="onMessageRightClick($event, message)"
                    >
                        <span class="user-name">
                            {{ displayNames?.get(message.source.userId) ?? message.source.userId }}
                        </span>
                        <Markdown :source="message.message" />
                    </div>
                </div>
            </div>
        </div>

        <ContextMenu ref="menu" :model="actions" />
        <div class="chat-input flex-row gap-sm padding-md flex-bottom">
            <Textbox
                v-model="text"
                v-in-view="focusTextbox"
                class="reply"
                :disabled="!connectionStore.isConnected"
                :placeholder="t('lobby.navbar.messages.message')"
                @keyup.enter.stop="sendMessage(text)"
            />
            <Button :disabled="!connectionStore.isConnected" @click="sendMessage(text)">{{ t("lobby.navbar.messages.send") }}</Button>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed, ref } from "vue";
import { chatStore, chat } from "@renderer/store/chat.store";
import { connectionStore } from "@renderer/store/connection.store";
import { useDexieLiveQueryWithDeps } from "@renderer/composables/useDexieLiveQuery";
import { LobbyId, PartyId, UserId } from "tachyon-protocol/types";
import { me } from "@renderer/store/me.store";
import { db } from "@renderer/store/db";
import { useTypedI18n } from "@renderer/i18n";
import Button from "@renderer/components/controls/Button.vue";
import Textbox from "@renderer/components/controls/Textbox.vue";
import Markdown from "@renderer/components/misc/Markdown.vue";
import type { Message } from "@renderer/model/message";
import ContextMenu from "@renderer/components/common/ContextMenu.vue";
import { reportUserIconClass, useReportUser } from "@renderer/composables/useReportUser";

const props = defineProps<{
    type: "lobby" | "party" | "player";
    id: LobbyId | PartyId | UserId | undefined;
}>();

const { t } = useTypedI18n();

function focusTextbox(el: HTMLElement) {
    if (el.firstElementChild && el.firstElementChild instanceof HTMLElement) {
        el.firstElementChild.focus();
    }
}

const messages = computed(() => {
    if (!props.id) return [];
    const chats = { lobby: chatStore.lobbyChats, party: chatStore.partyChats, player: chatStore.userChats }[props.type];
    return chats.get(props.id) ?? [];
});

// Index keys would let Vue reuse an element whose once-only in-view binding has already fired
// for a message from another chat, leaving the new message unseen.
const messageKeys = new WeakMap<Message, number>();
let nextMessageKey = 0;
function messageKey(message: Message) {
    let key = messageKeys.get(message);
    if (key === undefined) {
        key = nextMessageKey++;
        messageKeys.set(message, key);
    }
    return key;
}

const displayNames = useDexieLiveQueryWithDeps(messages, async () => {
    const map = new Map<UserId, string>();
    await db.users.each(function (user) {
        map.set(user.userId, user.username);
    });
    return map;
});

const { openReportUser } = useReportUser();

const menu = ref<InstanceType<typeof ContextMenu>>();
const actions = ref<{ label: string; icon: string; command: () => void }[]>([]);

async function onMessageRightClick(event: MouseEvent, message: Message) {
    if (message.source.userId === me.userId) return;

    event.preventDefault();

    const user = await db.users.get(message.source.userId);
    if (!user) return;

    actions.value = [
        {
            label: t("lobby.components.user.reportUser.menuLabel"),
            icon: reportUserIconClass,
            command: () => openReportUser(user, message),
        },
    ];

    menu.value?.show(event);
}

const text = ref("");
const newMessage = ref("");

function sendMessage(messageText: string) {
    // Button's disabled prop only styles the control, it does not stop the click.
    if (!connectionStore.isConnected || !props.id) return;

    chat.requestSend({
        target: props.type === "player" ? { type: "player", userId: props.id } : { type: props.type },
        message: messageText,
    });
    newMessage.value = "";
    text.value = "";
}
</script>

<style lang="scss" scoped>
.chat-panel,
.message-container {
    min-height: 0;
}
.message-container {
    flex: 1 1 0;
}
.chat-input {
    flex: 0 0 auto;
}
.messages {
    display: flex;
    flex-direction: column-reverse;
    overflow-y: scroll;
    padding: var(--space-md);
    flex: 1 1 auto;
    min-height: 0;
}
.no-messages {
    align-self: center;
    opacity: 0.5;
    font-style: italic;
    padding: var(--space-sm) var(--space-md);
}
.message {
    word-break: break-word;
    padding: var(--space-sm) var(--space-md);
    user-select: text;
    display: flex;
    flex-direction: row;
    background: var(--surface-2);
    border: 1px solid var(--line-subtle);
    border-radius: var(--radius-sm);
    align-self: flex-start;
    &.fromMe {
        align-self: flex-end;
        background: var(--surface-4);
    }
}
.user-name {
    margin-right: var(--space-md);
    padding: var(--space-sm) var(--space-md);
    overflow-wrap: normal;
    word-break: normal;
    font-weight: var(--font-weight-bold);
}
.reply-container {
    padding: var(--space-md);
    padding-right: var(--space-xl);
}
.reply {
    width: 100%;
}
</style>
