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
    line-height: var(--line-height-normal);

    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4) {
        margin: var(--space-xl) 0 var(--space-md);
        font-weight: var(--font-weight-semibold);
    }
    :deep(h1) {
        margin-top: 0;
        font-size: var(--font-size-24);
    }
    :deep(h2) {
        font-size: var(--font-size-20);
    }
    :deep(h3),
    :deep(h4) {
        font-size: var(--font-size-16);
    }
    :deep(p),
    :deep(ul),
    :deep(ol),
    :deep(table) {
        margin: 0 0 var(--space-md);
    }
    :deep(ul),
    :deep(ol) {
        display: block;
        padding-left: var(--space-xxl);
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
        padding: var(--space-sm) var(--space-md);
        border: 1px solid var(--line-strong);
        text-align: left;
    }
}
</style>
