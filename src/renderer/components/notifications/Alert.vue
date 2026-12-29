<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div :class="`alert ${alert.severity}`">
        <div class="icon"><Icon :icon="icon" height="21"></Icon></div>
        <div class="text">{{ alert.text }}</div>
        <div class="close" @click="onClose"><Icon :icon="closeThick" height="21"></Icon></div>
    </div>
</template>

<script lang="ts" setup>
import { Icon } from "@iconify/vue";
import alertCircleOutline from "@iconify-icons/mdi/alert-circle-outline";
import alertOutline from "@iconify-icons/mdi/alert-outline";
import closeThick from "@iconify-icons/mdi/close-thick";
import infoOutline from "@iconify-icons/mdi/information-outline";
import { computed } from "vue";

import { Alert } from "@renderer/model/notifications";

import { notificationsApi } from "@renderer/api/notifications";

const props = defineProps<{
    alert: Alert;
}>();

const icon = computed(() => {
    if (props.alert.severity === "error") {
        return alertCircleOutline;
    } else if (props.alert.severity === "warning") {
        return alertOutline;
    } else {
        return infoOutline;
    }
});

function onClose() {
    notificationsApi.closeNotification(props.alert);
}

if (props.alert.timeoutMs) {
    setTimeout(() => {
        notificationsApi.closeNotification(props.alert);
    }, props.alert.timeoutMs);
}

if (props.alert.timeoutMs) {
    setTimeout(() => {
        // api.notifications.closeNotification(props.alert);
    }, props.alert.timeoutMs);
}
</script>

<style lang="scss" scoped>
.alert {
    display: flex;
    align-self: center;
    border-radius: var(--radius-sm);
    pointer-events: auto;
    text-align: center;
    flex-direction: row;
    gap: var(--space-md);
    align-items: center;
    justify-content: space-between;
    font-size: var(--font-size-16);
    box-shadow: 1px 1px 5px var(--shadow-3);
    height: 30px;
    overflow: hidden;
    margin-bottom: var(--space-sm);
    border-top: 1px solid var(--line-emphasis);
    background: linear-gradient(
        to bottom,
        color-mix(in srgb, var(--accent-info) 30%, var(--bg-3)),
        color-mix(in srgb, var(--accent-info) 30%, var(--bg-2))
    );
    max-width: fit-content;
    &.error {
        border-top: 1px solid var(--line-bright);
        background: linear-gradient(to bottom, var(--accent-danger), color-mix(in srgb, var(--accent-danger) 75%, var(--bg)));
    }
    &.warning {
        border-top: 1px solid var(--line-bright);
        background: linear-gradient(
            to bottom,
            color-mix(in srgb, var(--accent-primary) 80%, var(--bg)),
            color-mix(in srgb, var(--accent-primary) 60%, var(--bg))
        );
    }
}
.icon {
    display: flex;
    padding-left: var(--space-md);
}
.text {
    white-space: nowrap;
}
.close {
    color: var(--text-secondary);
    padding-right: var(--space-md);
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    &:hover {
        color: var(--text-primary);
    }
}
</style>
