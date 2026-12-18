<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Rank diamonds, small size: three diamonds, filled up to the rank (the highest difficulty completed; 0 when none).
Used in the dropdown's rank slot and under the necklace's pearls. Structure only; every value is a token.
-->

<template>
    <span class="ui-rank" role="img" :aria-label="label ?? `${rank} / 3`">
        <template v-for="n in 3" :key="n">
            <span v-if="n <= rank" class="diamond earned"></span>
            <svg v-else class="diamond empty" viewBox="0 0 7 7" aria-hidden="true">
                <path d="M3.5 0L7 3.5L3.5 7L0 3.5Z" />
            </svg>
        </template>
    </span>
</template>

<script lang="ts" setup>
withDefaults(defineProps<{ rank?: 0 | 1 | 2 | 3; /** The accessible name; defaults to "rank / 3". */ label?: string }>(), {
    rank: 0,
    label: undefined,
});
</script>

<style lang="scss" scoped>
.ui-rank {
    display: inline-flex;
    gap: var(--rank-gap);
}

/* A diamond is the box cut to its four edge midpoints. */
.diamond {
    display: block;
    width: var(--rank-diamond-size);
    height: var(--rank-diamond-size);
    clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
}

.earned {
    background: var(--rank-earned);
}

/* The stroke is centred on the outline; the clip keeps its inner half, which is an inside stroke. */
.empty {
    fill: none;
    stroke: var(--rank-empty);
    stroke-width: var(--rank-empty-stroke-width);
}
</style>
