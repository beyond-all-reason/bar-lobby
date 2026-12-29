<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The latest news headlines, right-aligned under a small heading. Each opens its post in the browser; the heading
opens the news section. Structure only; every value is a token.
-->

<template>
    <section v-if="entries.length" class="headlines">
        <button class="kicker" type="button" @click="router.push('/news')">{{ kicker }}</button>
        <button v-for="entry in entries" :key="entry.id" class="item" type="button" @click="open(entry)">
            {{ entry.title?.replace(" ⇀ News ★ Beyond All Reason RTS", "") }}
        </button>
    </section>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import type { NewsFeedEntry } from "@main/services/news.service";
import { miscApi } from "@renderer/api/misc";
import { shellApi } from "@renderer/api/shell";

const props = withDefaults(defineProps<{ count?: number }>(), { count: 3 });

const router = useRouter();
const entries = ref<NewsFeedEntry[]>([]);
const kicker = computed(() => String(router.getRoutes().find((r) => r.path === "/news")?.meta.title ?? ""));

onMounted(async () => {
    try {
        entries.value = (await miscApi.getNewsRssFeed(props.count))?.entries ?? [];
    } catch (error) {
        // Headlines are extra: without a connection the home screen simply has none.
        console.warn("Headlines unavailable", error);
    }
});

function open(entry: NewsFeedEntry) {
    if (entry.link) shellApi.openInBrowser(entry.link);
}
</script>

<style lang="scss" scoped>
.headlines {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--headlines-gap);
    font-family: var(--headlines-font);
}

.kicker,
.item {
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    white-space: nowrap;
    cursor: pointer;
}

.kicker {
    font-size: var(--headlines-kicker-size);
    font-weight: var(--headlines-kicker-weight);
    letter-spacing: var(--headlines-kicker-tracking);
    text-transform: var(--headlines-kicker-case);
    color: var(--headlines-kicker);
}

.item {
    font-size: var(--headlines-item-size);
    font-weight: var(--headlines-item-weight);
    color: var(--headlines-item);

    &:hover {
        color: var(--headlines-item-hover);
    }
}
</style>
