<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

// a news feed component that displays the latest news from this rss feed https://www.beyondallreason.info/microblogs/rss.xml
<template>
    <div class="fullheight fullwidth flex-col">
        <div class="news">
            <NewsTile :news="item" v-for="item in newsRssFeed?.entries" v-bind:key="item.id" class="news-tile" />
        </div>
    </div>
</template>
<script lang="ts" setup>
import NewsTile from "@renderer/components/misc/NewsTile.vue";
import { miscApi } from "@renderer/api/misc";

const newsRssFeed = await miscApi.getNewsRssFeed(3);
</script>

<style lang="scss" scoped>
.news {
    height: 100%;
    width: 100%;
    display: grid;
    grid-gap: var(--space-lg);
}
</style>
