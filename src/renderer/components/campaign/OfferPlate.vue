<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
An offer on campaign select: an opaque plate with slanted sides that comes down the screen's dividing line and lands
in the middle, with a kicker, a name, a line about it, and its buttons. Structure only; every value is a token.
-->

<template>
    <section class="offer-plate">
        <div class="kicker">{{ kicker }}</div>
        <h2 class="name">{{ name }}</h2>
        <p class="body">{{ body }}</p>
        <div class="buttons">
            <slot />
        </div>
    </section>
</template>

<script lang="ts" setup>
defineProps<{ kicker: string; name: string; body: string }>();
</script>

<style lang="scss" scoped>
.offer-plate {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--campaign-select-gap);
    width: var(--tutorial-modal-width);
    padding: var(--tutorial-modal-pad-y) var(--tutorial-modal-pad-x);
    background: var(--tutorial-modal-fill);
    // Its left and right edges lean as the dividing line does; no lean is a plain rectangle.
    clip-path: polygon(var(--tutorial-modal-lean) 0, 100% 0, calc(100% - var(--tutorial-modal-lean)) 100%, 0 100%);
    text-align: center;
}

.kicker {
    font-family: var(--campaign-kicker-font);
    font-size: var(--campaign-kicker-size);
    letter-spacing: var(--campaign-kicker-tracking);
    text-transform: uppercase;
    color: var(--campaign-accent);
}

.name {
    margin: 0;
    font-family: var(--campaign-title-font);
    font-size: var(--campaign-name-size);
    color: var(--campaign-title);
}

.body {
    margin: 0;
    font-size: var(--campaign-body-size);
    color: var(--campaign-body);
}

.buttons {
    display: flex;
    gap: var(--campaign-actions-gap);
}
</style>
