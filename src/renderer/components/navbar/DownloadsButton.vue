<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Button
        class="icon download-button"
        :style="`--downloadPercent: ${Math.round(totalDownloadPercent * 100)}%; --failedPercent: ${Math.round(failedDownloadPercent * 100)}%`"
        :class="{ pulse: isDownloading }"
    >
        <Icon :icon="download" :height="40" />
    </Button>
</template>

<script lang="ts" setup>
import { Icon } from "@iconify/vue";
import download from "@iconify-icons/mdi/download";
import { computed } from "vue";

import Button from "@renderer/components/controls/Button.vue";
import { useDownloadProgress } from "@renderer/composables/useDownloadProgress";

const { allDownloads, totalDownloadPercent, failedDownloadPercent } = useDownloadProgress();
const isDownloading = computed(() => allDownloads.value.length > 0);
</script>

<style lang="scss" scoped>
@use "@renderer/styles/_mixins.scss" as *;
.download-button {
    position: relative;
    &:before {
        @include fullsize;
        width: calc(100% - 2px);
        top: 0;
        left: 1px;
        z-index: -1;
        background:
            radial-gradient(ellipse at top, color-mix(in srgb, var(--data-positive) 68.5%, transparent), transparent),
            radial-gradient(ellipse at bottom, color-mix(in srgb, var(--accent-confirm) 27.8%, transparent), transparent);
        background-repeat: no-repeat;
        background-position: 0 100%;
        background-size: 100% var(--downloadPercent);
        transform: scale(105%);
        transition: background-size 300ms cubic-bezier(0.23, 0.29, 0.04, 1);
    }
    &:hover:before {
        background:
            radial-gradient(ellipse at top, color-mix(in srgb, var(--data-positive) 88.4%, transparent), transparent),
            radial-gradient(ellipse at bottom, var(--accent-confirm), transparent);
        background-size: 100% var(--downloadPercent);
        background-repeat: no-repeat;
        background-position: 0 100%;
    }
    &.pulse:before {
        animation: pulse 1s infinite;
    }
    &:after {
        content: "";
        position: absolute;
        left: 1px;
        width: calc(100% - 2px);
        bottom: var(--downloadPercent);
        height: var(--failedPercent);
        z-index: -1;
        background: linear-gradient(
            to top,
            color-mix(in srgb, var(--accent-danger) 75%, transparent),
            color-mix(in srgb, var(--accent-danger) 35%, transparent)
        );
        transform: scaleX(105%);
        transition:
            bottom 300ms cubic-bezier(0.23, 0.29, 0.04, 1),
            height 300ms cubic-bezier(0.23, 0.29, 0.04, 1);
    }
}

@keyframes pulse {
    0% {
        background-color: transparent;
    }
    50% {
        background-color: var(--surface-1);
    }
    100% {
        background-color: transparent;
    }
}
</style>
