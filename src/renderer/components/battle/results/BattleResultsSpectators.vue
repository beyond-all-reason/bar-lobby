<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div v-if="spectators.length" class="spectators">
        <div class="header" :class="{ mine: containsMe }" @click="collapsed = !collapsed">
            <Icon :icon="collapsed ? chevronRight : chevronDown" height="20" />
            <Icon :icon="eye" height="20" />
            <span>{{ t("lobby.components.battle.battleResults.spectators") }}</span>
            <span class="count">{{ spectators.length }}</span>
        </div>
        <div v-if="!collapsed" class="members">
            <BattleResultsPlayer
                v-for="spectator in spectators"
                :key="spectator.userId"
                :userId="spectator.userId"
                :name="spectator.name"
            />
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed, ref } from "vue";
import { Icon } from "@iconify/vue";
import eye from "@iconify-icons/mdi/eye";
import chevronDown from "@iconify-icons/mdi/chevron-down";
import chevronRight from "@iconify-icons/mdi/chevron-right";
import type { BattleResultsSpectator } from "@renderer/model/battleResults";
import { useTypedI18n } from "@renderer/i18n";
import BattleResultsPlayer from "@renderer/components/battle/results/BattleResultsPlayer.vue";
import { me } from "@renderer/store/me.store";

const props = defineProps<{
    spectators: BattleResultsSpectator[];
}>();

const { t } = useTypedI18n();

const containsMe = computed(() => props.spectators.some((spectator) => spectator.userId === me.userId));

const collapsed = ref(true);
</script>

<style lang="scss" scoped>
.spectators {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
}
.header {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    padding: var(--space-sm) var(--space-md);
    font-weight: var(--font-weight-semibold);
    cursor: pointer;
    opacity: 0.8;
    background: var(--surface-1);
    border: 1px solid transparent;
    border-bottom-color: var(--line-subtle);
    &.mine {
        opacity: 1;
        border-color: var(--line-emphasis);
        background: var(--surface-2);
    }
    &:hover {
        background: var(--surface-3);
    }
}
.count {
    margin-left: auto;
    opacity: 0.6;
}
.members {
    display: flex;
    flex-direction: column;
    gap: var(--space-xs);
}
</style>
