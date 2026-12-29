<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="scenario-tile">
        <div class="title">
            {{ scenario.title }}
        </div>
    </div>
</template>

<script lang="ts" setup>
import { Scenario } from "@main/content/game/scenario";
import { toBarUrl } from "@shared/bar-url";
import { ref } from "vue";

const props = defineProps<{
    scenario: Scenario;
}>();

const backgroundImageCss = ref(`url('${toBarUrl(props.scenario.imagepath)}')`);
</script>

<style lang="scss" scoped>
@use "@renderer/styles/_mixins.scss" as *;
.scenario-tile {
    height: 200px;
    display: flex;
    align-items: flex-end;
    justify-content: flex-start;
    position: relative;
    border: 4px solid var(--shadow-1);
    outline: 1px solid var(--line-subtle);
    outline-offset: -1px;
    overflow: hidden;
    transition: 0.1s all;
    will-change: outline;
    &:before {
        @include fullsize;
        background-image: v-bind("backgroundImageCss");
        background-position: center;
        background-size: cover;
        background-repeat: no-repeat;
        transform: scale(1.1);
        transition: 0.1s all;
        filter: saturate(0) brightness(0.8) contrast(1);
        will-change: transform, filter;
    }
    &:after {
        @include fullsize;
        z-index: 1;
        background: linear-gradient(transparent 70%, var(--scrim-6));
        outline: 1px solid var(--line-strong);
        outline-offset: -1px;
        transition: 0.1s all;
    }
    &:hover,
    &.selected {
        &:before {
            transform: scale(1);
            filter: saturate(1) brightness(1.1) contrast(1.1);
        }
        outline: 1px solid var(--accent-confirm);
        box-shadow: 0 8px 15px color-mix(in srgb, var(--accent-confirm) 40%, transparent);
    }
}
.title {
    font-size: var(--font-size-24);
    text-align: left;
    font-weight: var(--font-weight-medium);
    z-index: 2;
    padding: var(--space-md);
    padding-bottom: var(--space-sm);
    width: 100%;
    transition: 0.1s all;
}
</style>
