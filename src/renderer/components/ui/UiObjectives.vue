<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
A list of objectives: a small title over rows, each an icon and a line, with an optional status at the right of each
row (done, failed, cancelled) or a count in its place ("1 / 3"). The icon is the scoped `icon` slot; without it the
icon cell shows empty. The list is as wide as where it is placed. `tall` is the taller row height, and a row grows
past its height for a line too long for one.
Structure only; every value is a token.
-->

<template>
    <section class="ui-objectives" :class="{ 'is-tall': tall }">
        <h2 class="title">{{ title }}</h2>
        <ul class="rows">
            <li v-for="(item, index) in items" :key="index" class="row">
                <span class="icon"><slot name="icon" :item="item" /></span>
                <span class="text">{{ item.text }}</span>
                <span v-if="item.status" class="status" :class="`is-${item.status}`">{{ statusWords[item.status] }}</span>
                <span v-else-if="item.count" class="status is-count">{{ item.count }}</span>
            </li>
        </ul>
    </section>
</template>

<script lang="ts" setup>
export interface Objective {
    text: string;
    status?: "done" | "failed" | "cancelled";
    /** Progress so far, in place of a status: "1 / 3", "08:12". */
    count?: string;
}

withDefaults(
    defineProps<{
        title?: string;
        items: Objective[];
        tall?: boolean;
        /** The words shown for each status. */
        statusWords?: Record<"done" | "failed" | "cancelled", string>;
    }>(),
    { title: "Objectives", tall: false, statusWords: () => ({ done: "✓ Done", failed: "✕ Failed", cancelled: "Cancelled" }) }
);
</script>

<style lang="scss" scoped>
.ui-objectives {
    --_row: var(--objectives-row-height);

    display: flex;
    flex-direction: column;
    gap: var(--objectives-title-gap);
    font-family: var(--objectives-font);
    line-height: normal;
}

.ui-objectives.is-tall {
    --_row: var(--objectives-row-height-tall);
}

.title {
    margin: 0;
    font-size: var(--objectives-title-size);
    font-weight: var(--objectives-title-weight);
    letter-spacing: var(--objectives-title-tracking);
    color: var(--objectives-title);
    text-transform: uppercase;
}

.rows {
    margin: 0;
    padding: var(--objectives-pad);
    border: var(--objectives-edge-width) solid var(--objectives-edge);
    background: var(--objectives-fill);
    list-style: none;
}

.row {
    display: flex;
    align-items: stretch;
    min-height: var(--_row);
}

.row + .row {
    border-top: var(--objectives-edge-width) solid var(--objectives-row-rule);
}

.icon {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: var(--objectives-icon-width);
    background: var(--objectives-icon-fill);
    font-size: var(--objectives-icon-label-size);
    color: var(--objectives-icon-label);
}

.text {
    flex: 1;
    align-self: center;
    padding: 0 var(--objectives-text-pad);
    font-size: var(--objectives-text-size);
    color: var(--objectives-text);
}

.status {
    flex: none;
    align-self: flex-end;
    padding: var(--objectives-text-pad);
    font-size: var(--objectives-status-size);
    font-weight: var(--objectives-status-weight);
    letter-spacing: var(--objectives-status-tracking);
    text-transform: uppercase;
    white-space: nowrap;
}

.status.is-done {
    color: var(--objectives-status-done);
}

.status.is-failed {
    color: var(--objectives-status-failed);
}

.status.is-cancelled {
    color: var(--objectives-status-cancelled);
}

.status.is-count {
    color: var(--objectives-status-count);
}
</style>
