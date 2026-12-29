<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Who is speaking, and what they are saying: the portrait, a panel with the speaker's name and the current line running
off to the right edge of the screen, and under the portrait the participants in the conversation, the speaking one
outlined. The portrait is the `portrait` slot; without it the frame shows empty. Placed on the 1920 x 1080 stage.
Structure only; every value is a token.
-->

<template>
    <section class="ui-speaker">
        <div class="now">
            <span class="portrait"><slot name="portrait" /></span>
            <div class="panel">
                <span class="name">{{ name }}</span>
                <p class="line">{{ line }}</p>
            </div>
        </div>
        <div class="others" aria-hidden="true">
            <span v-for="n in participants" :key="n" class="other" :class="{ 'is-speaking': n === speaking }"></span>
        </div>
    </section>
</template>

<script lang="ts" setup>
withDefaults(defineProps<{ name: string; line: string; participants?: number; speaking?: number }>(), { participants: 4, speaking: 1 });
</script>

<style lang="scss" scoped>
.ui-speaker {
    position: absolute;
    left: var(--speaker-left);
    right: 0;
    top: var(--speaker-top);
    display: flex;
    flex-direction: column;
    gap: var(--speaker-row-gap);
    font-family: var(--speaker-font);
    line-height: normal;
}

.now {
    display: flex;
    height: var(--speaker-portrait-height);
}

.portrait {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: var(--speaker-portrait-width);
    box-sizing: border-box;
    border: var(--speaker-portrait-edge-width) solid var(--speaker-portrait-edge);
    background: var(--speaker-portrait-fill);
    font-size: var(--speaker-portrait-label-size);
    color: var(--speaker-portrait-label);
}

.panel {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--speaker-panel-gap);
    box-sizing: border-box;
    padding: var(--speaker-panel-pad-top) var(--speaker-panel-pad-x) 0;
    border-style: solid;
    border-color: var(--speaker-panel-edge);
    border-width: var(--speaker-panel-edge-width) 0;
    background: var(--speaker-panel-fill);
}

.name {
    font-size: var(--speaker-name-size);
    font-weight: var(--speaker-name-weight);
    color: var(--speaker-name);
    text-transform: uppercase;
}

.line {
    width: var(--speaker-line-width);
    margin: 0;
    font-family: var(--speaker-line-font);
    font-size: var(--speaker-line-size);
    line-height: var(--speaker-line-height);
    color: var(--speaker-line);
}

.others {
    display: flex;
    gap: var(--speaker-others-gap);
}

.other {
    width: var(--speaker-other-width);
    height: var(--speaker-other-height);
    box-sizing: border-box;
    border: var(--speaker-portrait-edge-width) solid var(--speaker-other-edge);
    background: var(--speaker-portrait-fill);
}

.other.is-speaking {
    border-color: var(--speaker-other-edge-current);
}
</style>
