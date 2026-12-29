<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The title plate of the campaign screens: a dark plate hanging from the top edge at the centre, a small line over a
large one. Placed on the 1920 x 1080 stage. The plate's lower corners come in by the lean on each side. The plate is
as wide as the design's, and wider for a title that needs it.
Structure only; every value is a token.
-->

<template>
    <header class="ui-title-plate">
        <span class="plate" aria-hidden="true"></span>
        <span class="small">{{ small }}</span>
        <h1 class="large">{{ large }}</h1>
    </header>
</template>

<script lang="ts" setup>
defineProps<{ small: string; large: string }>();
</script>

<style lang="scss" scoped>
.ui-title-plate {
    position: absolute;
    // Centred on the middle of the design's plate.
    left: calc(var(--title-plate-left) + var(--title-plate-width) / 2);
    top: 0;
    transform: translateX(-50%);
    width: max-content;
    min-width: var(--title-plate-width);
    height: var(--title-plate-height);
    font-family: var(--title-plate-font);
    line-height: normal;
    text-align: center;
}

.plate {
    position: absolute;
    inset: 0;
    clip-path: polygon(0 0, 100% 0, calc(100% - var(--title-plate-lean)) 100%, var(--title-plate-lean) 100%);
    background: var(--title-plate-fill);
}

.small,
.large {
    position: absolute;
    left: 0;
    right: 0;
    margin: 0;
    white-space: nowrap;
}

.small {
    top: var(--title-plate-small-top);
    font-size: var(--title-plate-small-size);
    color: var(--title-plate-small);
}

// In the flow, so a long title widens the plate, with the plate's lean clear of it on each side.
.large {
    position: relative;
    padding: var(--title-plate-large-top) var(--campaign-plate-pad-x) 0;
    font-size: var(--title-plate-large-size);
    font-weight: var(--title-plate-large-weight);
    color: var(--title-plate-large);
}
</style>
