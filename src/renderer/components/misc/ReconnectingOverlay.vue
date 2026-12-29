<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Transition name="fade">
        <div v-if="isReconnecting" class="reconnecting-overlay">
            <div class="panel">
                <div class="status">
                    <Loader :absolute-position="false" />
                    <div class="text">{{ t("lobby.navbar.serverStatus.reconnecting") }}</div>
                </div>
                <Button class="slim" @click="playOffline">{{ t("lobby.views.index.playOffline") }}</Button>
            </div>
        </div>
    </Transition>
</template>

<script lang="ts" setup>
import { computed } from "vue";

import Loader from "@renderer/components/common/Loader.vue";
import Button from "@renderer/components/controls/Button.vue";
import { connectionLogic } from "@renderer/logic/connection";
import { connectionStore } from "@renderer/store/connection.store";
import { useTypedI18n } from "@renderer/i18n";

const { t } = useTypedI18n();

const isReconnecting = computed(() => connectionStore.isReconnecting);

async function playOffline() {
    await connectionLogic.goOffline();
}
</script>

<style lang="scss" scoped>
// Under the navbar's z-index of 2, so settings, exit and the connection status
// stay reachable. Covering them would take away the way out of this state.
.reconnecting-overlay {
    position: fixed;
    inset: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--scrim-4);
    backdrop-filter: blur(2px);
}

.panel {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-lg);
    padding: var(--space-3xl) var(--space-4xl);
    border-radius: var(--radius-sm);
    background: var(--scrim-6);
    border: 1px solid var(--line-strong);
    box-shadow: 0 4px 16px var(--shadow-3);
}

.status {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: var(--space-md);
}

.text {
    font-size: var(--font-size-18);
}

// Loader sizes itself with padding because its spinner is absolutely positioned
// off a zero-height box, so this has to stay large enough to contain the 32px
// ball rather than being zeroed out.
:deep(.loader) {
    padding: var(--space-lg);
}
</style>
