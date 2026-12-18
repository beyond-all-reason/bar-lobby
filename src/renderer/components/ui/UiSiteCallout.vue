<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
A callout: one mission's place on the planet as something to pick, a small ring on the site with the mission's number
and name beside it. Several are shown at once; picking one asks for that mission. The mission on show is not drawn as a
callout: it has the site marker. `at` is where the site is on the stage, as fractions of its width and height, worked
out by the caller from the camera. Structure only; every value is a token.
-->

<template>
    <button
        class="ui-site-callout"
        :class="{ 'is-won': won, 'is-current': current }"
        :style="{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }"
        :disabled="locked"
        type="button"
        @click="emit('pick')"
    >
        <span class="ring" aria-hidden="true"></span>
        <span class="label">
            <span class="name"
                ><span class="number">{{ number }}</span> {{ name }}</span
            >
            <span v-if="status" class="status">{{ status }}</span>
        </span>
    </button>
</template>

<script lang="ts" setup>
withDefaults(
    defineProps<{
        at: { x: number; y: number };
        number: number;
        name: string;
        /** A word under the name. */
        status?: string;
        won?: boolean;
        /** The one picked: the won ring, filled. */
        current?: boolean;
        /** Laid out but not open yet: drawn faint, and it does not answer. */
        locked?: boolean;
    }>(),
    { status: "", won: false, current: false, locked: false }
);

const emit = defineEmits<{ pick: [] }>();
</script>

<style lang="scss" scoped>
/* A point, with the ring centred on it and the label to its right. */
.ui-site-callout {
    position: absolute;
    display: flex;
    align-items: center;
    gap: var(--site-callout-gap);
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    font-family: var(--site-callout-font);
    line-height: normal;
    text-align: left;
    translate: calc(var(--site-callout-size) / -2) -50%;
    cursor: pointer;
}

.ui-site-callout:hover {
    background: none;
}

.ui-site-callout:disabled {
    opacity: var(--site-callout-locked-opacity);
    cursor: default;
}

.ring {
    flex: none;
    width: var(--site-callout-size);
    height: var(--site-callout-size);
    box-sizing: border-box;
    border: var(--site-callout-edge-width) solid var(--site-callout-edge);
    border-radius: var(--radius-round);
    background: var(--site-callout-fill);
}

.is-won .ring {
    border-color: var(--site-callout-edge-won);
}

.is-current .ring {
    border-color: var(--site-callout-edge-won);
    background: var(--site-callout-fill-current);
}

.ui-site-callout:hover:not(:disabled) .ring {
    background: var(--site-callout-fill-hover);
}

.label {
    display: flex;
    flex-direction: column;
    padding: var(--site-callout-pad-y) var(--site-callout-pad-x);
    background: var(--site-callout-label-fill);
    white-space: nowrap;
}

.name {
    font-size: var(--site-callout-name-size);
    font-weight: var(--site-callout-name-weight);
    color: var(--site-callout-name);
}

.number {
    font-size: var(--site-callout-number-size);
    color: var(--site-callout-number);
}

.status {
    font-size: var(--site-callout-status-size);
    color: var(--site-callout-status);
}
</style>
