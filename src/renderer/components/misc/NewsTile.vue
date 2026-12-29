<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="news-tile" :class="{ featured }" @click="openNews">
        <div class="title">{{ news.title?.replace(" ⇀ News ★ Beyond All Reason RTS", "") }}</div>
        <div class="description">
            {{ news.description }}
            <div class="cta">{{ t("lobby.components.misc.newsTile.clickToReadMore") }}</div>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { NewsFeedEntry } from "@main/services/news.service";
import { useImageBlobUrlCache } from "@renderer/composables/useImageBlobUrlCache";
import { ref } from "vue";
import { useTypedI18n } from "@renderer/i18n";
import { shellApi } from "@renderer/api/shell";

const { t } = useTypedI18n();

const props = defineProps<{
    news: NewsFeedEntry;
    featured?: boolean;
}>();

const { base64 } = useImageBlobUrlCache();
const newsThumbnail = props.news.thumbnailUrl;
const backgroundImageCss = newsThumbnail ? ref(`url('${base64(newsThumbnail, props.news.thumbnail || "")}')`) : ref();

const openNews = () => {
    if (props.news.link) shellApi.openInBrowser(props.news.link);
};
</script>

<style lang="scss" scoped>
@use "@renderer/styles/_mixins.scss" as *;
.news-tile {
    height: 250px;
    width: 340px;
    display: flex;
    align-items: flex-end;
    justify-content: flex-start;
    position: relative;
    overflow: hidden;
    transition: 0.1s all;
    will-change: outline;

    background: linear-gradient(var(--scrim-3), var(--scrim-2), var(--scrim-4));
    backdrop-filter: blur(10px) brightness(1) saturate(2); //doesn't support opacity transition
    border: 1px solid var(--line-strong);
    border-top: 1px solid var(--line-emphasis);
    border-bottom: 1px solid var(--line-strong);
    box-shadow:
        -1px 0 0 var(--shadow-2),
        1px 0 0 var(--shadow-2),
        0 1px 0 var(--shadow-2),
        0 -1px 0 var(--shadow-2),
        inset 0 0 50px var(--highlight-2),
        inset 0 3px 8px var(--highlight-2),
        3px 3px 10px var(--shadow-4);

    &:before {
        @include fullsize;
        background-image: v-bind("backgroundImageCss");
        background-position: center;
        background-size: cover;
        background-repeat: no-repeat;
        transform: scale(1.1);
        transition: 0.1s all;
        // filter: saturate(0) brightness(0.8) contrast(1);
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
        outline: 1px solid var(--line-bright);
    }

    &.featured {
        height: 100%;
        &:before {
            filter: saturate(1) brightness(1.1) contrast(1.1);
        }
    }

    // add a dark background to the text
    .title {
        font-size: var(--font-size-20);
        text-align: left;
        font-weight: var(--font-weight-medium);
        z-index: 2;
        padding: var(--space-md);
        padding-bottom: var(--space-sm);
        width: 100%;
        transition: 0.1s all;
        background: var(--scrim-5);
    }

    .description {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        padding: var(--space-xl);
        background: var(--scrim-6);
        color: var(--text-primary);
        opacity: 0;
        transition: 0.2s opacity;
        .cta {
            margin-top: var(--space-xl);
            color: var(--accent-primary);
            font-weight: var(--font-weight-semibold);
            cursor: pointer;
        }
    }

    &:hover {
        .title {
            opacity: 0;
        }
        .description {
            opacity: 1;
        }
    }
}
</style>
