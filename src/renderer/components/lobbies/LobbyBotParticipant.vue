<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div @contextmenu="onRightClick">
        <TeamParticipant>
            <div class="flex-row flex-center">
                <GameIconsVelociraptor v-if="isRaptor(bot)" />
                <Icon v-else-if="isScavenger(bot)" :icon="robotAngry" />
                <Icon v-else :icon="robot" />
            </div>
            <div class="bot-name">{{ bot.name }}</div>
            <Select
                v-if="profileOption"
                class="bot-difficulty"
                data-test="bot-difficulty"
                :ariaLabel="t('lobby.components.battle.botParticipant.difficulty')"
                :modelValue="bot.options?.[profileOption.key] ?? profileOption.default"
                :options="profileChoices"
                optionLabel="name"
                optionValue="key"
                @update:model-value="setProfile"
            />
            <div class="flex-row flex-right">
                <div class="flex-row flex-center"><Icon :icon="desktopTower" /></div>
                <div class="hostname">{{ hostName }}</div>
            </div>
        </TeamParticipant>
        <LuaOptionsModal
            :id="`configure-bot-${bot.name}`"
            :title="t('lobby.components.battle.botParticipant.configureBot')"
            v-model="botOptionsOpen"
            :options="convertedOptions"
            :sections="botOptions"
            @set-options="setBotOptions"
            @close="submitBotOptions"
        />
        <ContextMenu ref="menu" :model="actions" />
    </div>
</template>

<script lang="ts" setup>
import type { LobbyBot } from "@renderer/components/lobbies/lobby.types";
import { Icon } from "@iconify/vue";
import robot from "@iconify-icons/mdi/robot";
import robotAngry from "@iconify-icons/mdi/robot-angry";
import desktopTower from "@iconify-icons/mdi/desktop-tower";
import { computed, ref } from "vue";
import { useTypedI18n } from "@renderer/i18n";
import LuaOptionsModal from "@renderer/components/battle/LuaOptionsModal.vue";
import TeamParticipant from "@renderer/components/battle/TeamParticipant.vue";
import ContextMenu from "@renderer/components/common/ContextMenu.vue";
import Select from "@renderer/components/controls/Select.vue";
import { useBotOptions } from "@renderer/composables/useBotOptions";
import GameIconsVelociraptor from "@renderer/components/icons/GameIconsVelociraptor.vue";
import { computedAsync } from "@vueuse/core";
import { LobbyUpdateBotRequestData } from "tachyon-protocol/types";
import { User } from "@main/model/user";
import { RAPTORS_AI, SCAVENGERS_AI } from "@shared/battle-types";
import { lobby } from "@renderer/store/lobby.store";
import { db } from "@renderer/store/db";

const { t } = useTypedI18n();

const props = defineProps<{
    bot: LobbyBot;
    teamId: string;
    hostId: string;
    botId: string;
}>();

const botOptionsOpen = ref(false);
const menu = ref<InstanceType<typeof ContextMenu>>();

let optionsToSubmit: { [k: string]: string | null } = {};

const actions = computed(() => [
    {
        label: t("lobby.components.battle.botParticipant.configure"),
        command: openConfigureModal,
    },
    {
        label: t("lobby.components.battle.botParticipant.kick"),
        command: kickBot,
    },
]);

const { sections: botOptions, profileOption, profileChoices } = useBotOptions(() => props.bot.shortName);

const convertedOptions = computed(() => {
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    const record: Record<string, any> = {};
    for (const key in props.bot.options) {
        record[key] = props.bot.options[key];
    }
    return record;
});

const hostName = computedAsync(async () => {
    // User and number is only shown as a placeholder if we have a delay in getting the user's name from the server
    const name = t("lobby.navbar.messages.userID") + " " + props.hostId;
    if (props.hostId) {
        const cached: User = (await db.users.get(props.hostId)) as User;
        if (cached != undefined) {
            return await cached.username;
        }
    }
    return name;
});

function onRightClick(event: MouseEvent) {
    if (menu.value) {
        menu.value.show(event);
    }
}

function kickBot() {
    lobby.requestRemoveBot({ id: props.botId });
}

function openConfigureModal() {
    botOptionsOpen.value = true;
}

// We don't want to change settings until we get done with altering them.
// As a result, we simply collect changes elsewhere and then once the modal is
// closed, we submit if there are any changes.
// Note that these are reset to match the server if an update is received from the server.
// This forces the user to lose any pending changes, but ensures synchronization between the two.
function setBotOptions(options: Record<string, unknown>) {
    optionsToSubmit = {};
    for (const optionKey in options) {
        let option = options[optionKey];
        optionsToSubmit[optionKey] = String(option);
    }
    // The LuaOptionsModal will delete keys that match their default setting.
    // Tachyon requires us to send 'null' if we are clearing the value.
    // So we have to check for now-missing properties and send them as null.
    for (const optionKey in props.bot.options) {
        // for every bot property from server
        if (options[optionKey] == undefined) {
            // if modal options is missing the matching key from properties...
            optionsToSubmit[optionKey] = null; //we set it to null explicitly.
        }
    }
}

function submitBotOptions() {
    const changedOptions = {};
    if (Object.keys(optionsToSubmit).length != 0) {
        for (const optionKey in optionsToSubmit) {
            const option = optionsToSubmit[optionKey];
            if (props.bot.options && props.bot.options[optionKey] != optionsToSubmit[optionKey]) {
                changedOptions[optionKey] = option;
            }
        }
        if (Object.keys(changedOptions).length != 0) {
            const botOptions: LobbyUpdateBotRequestData = { id: props.botId, options: changedOptions };
            lobby.requestUpdateBot(botOptions);
        }
    }
}

function setProfile(profile: string) {
    if (!profileOption.value) return;
    const { key } = profileOption.value;
    const value = profile === profileOption.value.default ? null : profile;
    if ((props.bot.options?.[key] ?? null) === value) return;
    lobby.requestUpdateBot({ id: props.botId, options: { [key]: value } });
}

function isRaptor(bot: LobbyBot): boolean {
    return bot.shortName === RAPTORS_AI;
}

function isScavenger(bot: LobbyBot): boolean {
    return bot.shortName === SCAVENGERS_AI;
}
</script>

<style lang="scss" scoped>
.bot-type {
    opacity: 0.5;
}

.bot-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.bot-difficulty {
    flex: 0 1 160px;
    min-width: 0;
    margin-left: 8px;
    font-size: 12px;
}

.hostname {
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow-x: hidden;
    overflow-y: visible;
    scrollbar-width: none;
}
</style>
