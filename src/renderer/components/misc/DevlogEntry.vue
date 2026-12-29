<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="dev-entry" :class="{ clickable: entry?.link }" @click="openEntry">
        <div class="dev-title">
            {{ title }}
        </div>
        <div v-if="entry?.published" class="dev-date">
            {{ formatDistanceToNow(entry.published, { addSuffix: true }) }}
        </div>
        <div ref="desc" class="dev-desc">{{ description }}</div>
        <div v-if="truncated && entry?.link" class="read-more">{{ t("lobby.components.misc.devlogFeed.readMore") }}</div>
    </div>
</template>
<script lang="ts" setup>
import { NewsFeedEntry } from "@main/services/news.service";
import { formatDistanceToNow } from "date-fns";
import { computed, ref, useTemplateRef } from "vue";
import { useResizeObserver } from "@vueuse/core";
import { useTypedI18n } from "@renderer/i18n";
import { shellApi } from "@renderer/api/shell";

const { entry } = defineProps<{ entry: NewsFeedEntry | undefined }>();
const { t } = useTypedI18n();

const title = computed(() => entry?.title?.replace(" ⇀ Microblog ★ Beyond All Reason RTS", ""));
const description = computed(() => entry?.description?.split("|")[1]?.trim());

// "Read more" only shows when the description is cut off by the line clamp.
const desc = useTemplateRef<HTMLElement>("desc");
const truncated = ref(false);
useResizeObserver(desc, () => {
    if (desc.value) truncated.value = desc.value.scrollHeight > desc.value.clientHeight;
});

function openEntry() {
    if (entry?.link) shellApi.openInBrowser(entry.link);
}
</script>
<style lang="scss" scoped>
.dev-entry {
    padding: var(--space-md) var(--space-md);
    margin-bottom: var(--space-md);
    background: var(--scrim-4);
    border: 1px solid var(--line-strong);
    transition: 0.1s all;

    &.clickable {
        cursor: pointer;
        &:hover {
            background: var(--scrim-5);
            border-color: var(--line-bright);
        }
    }
}

.dev-title {
    font-size: 1.2em;
    font-weight: var(--font-weight-semibold);
}

.dev-date {
    font-size: 0.8em;
    margin-bottom: var(--space-sm);
    color: var(--text-secondary);
}

.dev-desc {
    color: var(--text-secondary);
    font-size: 1em;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
}

.read-more {
    margin-top: var(--space-sm);
    color: var(--accent-primary);
    font-weight: var(--font-weight-semibold);
}
</style>
