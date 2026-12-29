<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div class="text" v-html="processedText"></div>
</template>
<script lang="ts" setup>
import markdownRenderer from "@renderer/utils/mardown";
import { computedAsync } from "@vueuse/core";
import DOMPurify from "dompurify";
import { marked } from "marked";

const props = defineProps<{
    source: string;
    allowLinks?: boolean;
}>();

const allowedTags = ["p", "em", "b", "strong", "ul", "ol", "li", "code", "pre", "blockquote", "span", "del", "body"];
const allowedAttributes: string[] = [];
if (props.allowLinks) {
    allowedTags.push("a");
    allowedAttributes.push("href");
    allowedAttributes.push("target");
    // markdownRenderer.link = (href, title, text) => {
    //     return `<a href="${href}" target="_blank">${text}</a>`;
    // };
}

const processedText = computedAsync(async () => {
    const markdown = await marked.parse(props.source, { renderer: markdownRenderer });
    return DOMPurify.sanitize(markdown, {
        ALLOWED_ATTR: allowedAttributes,
        ALLOWED_TAGS: allowedTags,
    });
});
</script>
<style lang="scss" scoped>
.text {
    width: 100%;
    word-break: break-word;
    padding: var(--space-sm) var(--space-md);
    user-select: text;
    .system & {
        color: var(--accent-info);
        font-weight: var(--font-weight-semibold);
    }

    :deep(code) {
        border-radius: var(--radius-md);
        border: 1px solid var(--text-primary);
        padding: var(--space-xxs);
        background-color: var(--bg-2);
        font-family: monospace;
    }
}
</style>
