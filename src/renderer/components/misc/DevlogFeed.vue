<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

// a news feed component that displays the latest news from this rss feed https://www.beyondallreason.info/microblogs/rss.xml
<template>
    <div class="fullheight fullwidth flex-col">
        <div class="devlog-title">{{ t("lobby.components.misc.devlogFeed.latestChanges") }}</div>
        <div class="devlog-entries scroll-container">
            <DevlogEntry v-for="entry in devlogRssFeed?.entries" :entry="entry" :key="entry.id" />
        </div>
    </div>
</template>
<script lang="ts" setup>
import DevlogEntry from "@renderer/components/misc/DevlogEntry.vue";
import { useTypedI18n } from "@renderer/i18n";
import { miscApi } from "@renderer/api/misc";

const { t } = useTypedI18n();

const devlogRssFeed = await miscApi.getDevlogRssFeed(20);
</script>

<style lang="scss" scoped>
.devlog-title {
    margin-top: var(--space-3xl);
    margin-bottom: var(--space-lg);
    align-self: center;
    filter: drop-shadow(3px 3px 5px var(--shadow-4));
    text-transform: uppercase;
}

.devlog-entries {
    background-color: var(--bg);
    background: radial-gradient(ellipse at center, var(--surface-2) 0%, transparent 70%);
}
</style>
