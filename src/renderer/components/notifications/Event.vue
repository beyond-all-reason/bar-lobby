<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="event" @click="onClick">
        <div class="text">{{ event.text }}</div>
        <div class="close" @click.stop="onClose">
            <Icon :icon="closeThick" height="21" />
        </div>
    </div>
</template>

<script lang="ts" setup>
import { Icon } from "@iconify/vue";
import closeThick from "@iconify-icons/mdi/close-thick";

import { Event } from "@renderer/model/notifications";

const props = defineProps<{
    event: Event;
}>();

function onClick() {
    props.event?.action?.();
}

function onClose() {
    // api.notifications.closeNotification(props.event);
}

if (props.event.timeoutMs) {
    setTimeout(() => {
        // api.notifications.closeNotification(props.event);
    }, props.event.timeoutMs);
}
</script>

<style lang="scss" scoped>
.event {
    display: flex;
    justify-content: center;
    align-items: center;
    width: 250px;
    height: 75px;
    position: relative;
    pointer-events: auto;
    border: 1px solid var(--line-subtle);
    box-shadow:
        1px 1px 3px var(--shadow-3),
        inset 0 0 0 1px var(--highlight-2);
    background: linear-gradient(to bottom, var(--scrim-2), var(--scrim-4));
    backdrop-filter: blur(4px);
    &:hover {
        background: linear-gradient(to bottom, var(--surface-2), var(--scrim-3));
    }
}
.text {
    text-align: center;
    font-size: var(--font-size-18);
    padding: var(--space-sm) var(--space-md);
    padding-right: var(--space-xl);
}
.close {
    display: flex;
    position: absolute;
    top: 0;
    right: 0;
    padding: var(--space-sm);
    color: var(--text-disabled);
    margin-left: auto;
    &:hover {
        color: var(--text-primary);
    }
}
</style>
