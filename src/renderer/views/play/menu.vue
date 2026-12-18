<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<route lang="json5">
{ meta: { title: "Menu", order: 0, devOnly: true, scene: "home", transition: { name: "slide-left" } } }
</route>

<template>
    <div class="home">
        <!-- The home screen: the view runs edge to edge under the floating bars, darkened at the top and bottom so they
        read, with the latest news at the bottom right. The game modes are the tabs on the bottom bar. (This comment
        stays inside the root: beside it, it would give the view two roots inside its transition.) -->
        <div class="scrim top"></div>
        <div class="scrim bottom"></div>
        <Headlines class="headlines" />
    </div>
</template>

<script lang="ts" setup>
import Headlines from "@renderer/components/chrome/Headlines.vue";
</script>

<style lang="scss" scoped>
.home {
    position: fixed;
    inset: 0;
    pointer-events: none;
}
.scrim {
    position: absolute;
    left: 0;
    right: 0;
    &.top {
        top: 0;
        height: var(--home-scrim-top-height);
        background: var(--home-scrim-top);
    }
    &.bottom {
        bottom: 0;
        height: var(--home-scrim-bottom-height);
        background: var(--home-scrim-bottom);
    }
}
.headlines {
    position: absolute;
    right: var(--headlines-right);
    bottom: var(--headlines-bottom);
    pointer-events: auto;
}
</style>
