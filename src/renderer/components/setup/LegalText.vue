<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!-- A whole markdown document. Markdown.vue is for short texts: it drops headings, tables and links. -->
<template>
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div class="legal-text" v-html="html"></div>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import DOMPurify from "dompurify";
import { Marked } from "marked";

const props = defineProps<{ source: string }>();

// An instance of its own, since utils/mardown.ts turns headings off on the shared one.
const markdown = new Marked({
    renderer: {
        // Links can't be followed from here, so the address is written out.
        link({ href, tokens }) {
            const text = this.parser.parseInline(tokens);

            return text === href ? text : `${text} (${href})`;
        },
    },
});

const ALLOWED_TAGS = [
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "p",
    "br",
    "hr",
    "em",
    "strong",
    "del",
    "ul",
    "ol",
    "li",
    "blockquote",
    "code",
    "pre",
];
const TABLE_TAGS = ["table", "thead", "tbody", "tr", "th", "td"];

const html = computed(() =>
    DOMPurify.sanitize(markdown.parse(props.source, { async: false }), {
        ALLOWED_TAGS: [...ALLOWED_TAGS, ...TABLE_TAGS],
        // Where a numbered list starts, which clauses can be referred to by.
        ALLOWED_ATTR: ["start"],
    })
);
</script>

<style lang="scss" scoped>
.legal-text {
    display: block;
    user-select: text;
    word-break: break-word;
    line-height: 1.5;

    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4) {
        margin: 20px 0 8px;
        font-weight: 600;
    }
    :deep(h1) {
        margin-top: 0;
        font-size: 24px;
    }
    :deep(h2) {
        font-size: 19px;
    }
    :deep(h3),
    :deep(h4) {
        font-size: 16px;
    }
    :deep(p),
    :deep(ul),
    :deep(ol),
    :deep(table) {
        margin: 0 0 12px;
    }
    :deep(ul),
    :deep(ol) {
        display: block;
        padding-left: 24px;
    }
    :deep(ul) {
        list-style: disc;
    }
    :deep(ol) {
        list-style: decimal;
    }
    :deep(li) {
        display: list-item;
    }
    :deep(th),
    :deep(td) {
        padding: 4px 10px;
        border: 1px solid rgba(255, 255, 255, 0.2);
        text-align: left;
    }
}
</style>
