<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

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
            <div v-if="!isScavengerOrRaptor(bot)" class="bot-controls">
                <Select
                    data-test="bot-faction"
                    :ariaLabel="t('lobby.components.battle.botParticipant.faction')"
                    :modelValue="bot.faction"
                    :options="factionOptions"
                    optionLabel="name"
                    optionValue="value"
                    @update:model-value="setFaction"
                />
                <Select
                    v-if="profileOption"
                    data-test="bot-difficulty"
                    :ariaLabel="t('lobby.components.battle.botParticipant.difficulty')"
                    :modelValue="bot.aiOptions[profileOption.key] ?? profileOption.default"
                    :options="profileChoices"
                    optionLabel="name"
                    optionValue="key"
                    @update:model-value="setProfile"
                />
            </div>
        </TeamParticipant>
        <LuaOptionsModal
            :id="`configure-bot-${bot.name}`"
            :title="t('lobby.components.battle.botParticipant.configureBot')"
            v-model="botOptionsOpen"
            :options="bot.aiOptions"
            :sections="botOptions"
            @set-options="setBotOptions"
        />
        <ContextMenu ref="menu" :model="actions" />
    </div>
</template>

<script lang="ts" setup>
import { Icon } from "@iconify/vue";
import robot from "@iconify-icons/mdi/robot";
import robotAngry from "@iconify-icons/mdi/robot-angry";
import { computed, ref } from "vue";
import { useTypedI18n } from "@renderer/i18n";

import LuaOptionsModal from "@renderer/components/battle/LuaOptionsModal.vue";
import TeamParticipant from "@renderer/components/battle/TeamParticipant.vue";
import { Bot, isRaptor, isScavenger, isScavengerOrRaptor } from "@main/game/battle/battle-types";
import ContextMenu from "@renderer/components/common/ContextMenu.vue";
import Select from "@renderer/components/controls/Select.vue";
import { battleActions } from "@renderer/store/battle.store";
import GameIconsVelociraptor from "@renderer/components/icons/GameIconsVelociraptor.vue";
import { useBotOptions } from "@renderer/composables/useBotOptions";
import { Faction } from "@shared/battle-types";

const { t } = useTypedI18n();

const props = defineProps<{
    bot: Bot;
    teamId: string;
}>();

const botOptionsOpen = ref(false);
const menu = ref<InstanceType<typeof ContextMenu>>();

const { sections: botOptions, profileOption, profileChoices } = useBotOptions(() => props.bot.aiShortName);

const factionOptions = computed(() => [
    { name: t("units.factions.arm"), value: Faction.Armada },
    { name: t("units.factions.cor"), value: Faction.Cortex },
]);

const actions = computed(() => [
    {
        label: t("lobby.components.battle.botParticipant.configure"),
        command: configureBot,
    },
    {
        label: t("lobby.components.battle.botParticipant.duplicate"),
        command: duplicateBot,
    },
    {
        label: t("lobby.components.battle.botParticipant.kick"),
        command: kickBot,
    },
]);

function onRightClick(event: MouseEvent) {
    if (menu.value) {
        menu.value.show(event);
    }
}

function kickBot() {
    battleActions.removeBot(props.bot);
}

// Duplicates this bot and its settings and gives it a new player id.
function duplicateBot() {
    battleActions.duplicateBot(props.bot, props.teamId);
}

function configureBot() {
    botOptionsOpen.value = true;
}

function setBotOptions(options: Record<string, unknown>) {
    battleActions.updateBotOptions(props.bot, options);
}

function setFaction(faction: Faction) {
    battleActions.updateBotFaction(props.bot, faction);
}

function setProfile(profile: string) {
    if (!profileOption.value) return;
    const { key } = profileOption.value;
    const options = { ...props.bot.aiOptions, [key]: profile };
    if (profile === profileOption.value.default) delete options[key];
    battleActions.updateBotOptions(props.bot, options);
}
</script>

<style lang="scss" scoped>
.bot-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.bot-controls {
    display: grid;
    flex: 1;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    min-width: 0;
    margin-left: 8px;
    font-size: 12px;
}

.bot-type {
    opacity: 0.5;
}
</style>
