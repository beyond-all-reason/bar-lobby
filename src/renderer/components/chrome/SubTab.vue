<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
A tab of the sub menu: a text label over an underline. States: default, hover and selected.
Structure only; every value is a token.
-->

<template>
    <button class="sub-tab" :class="{ selected }" type="button" :aria-current="selected ? 'page' : undefined">
        <span class="label"><slot /></span>
        <span class="underline" aria-hidden="true"></span>
    </button>
</template>

<script lang="ts" setup>
withDefaults(defineProps<{ selected?: boolean }>(), { selected: false });
</script>

<style lang="scss" scoped>
.sub-tab {
    --_label: var(--sub-tab-label);
    --_label-fill: none;
    --_underline: var(--sub-tab-underline);

    display: inline-flex;
    flex-direction: column;
    justify-content: center;
    gap: var(--sub-tab-gap);
    height: 100%;
    margin: 0;
    padding: 0 var(--sub-tab-pad-x);
    border: 0;
    background: none;
    color: var(--_label);
    cursor: pointer;
    // As much above the label as the underline takes below it, so the label stands in the middle of the strip.
    &::before {
        content: "";
        height: var(--sub-tab-underline-height);
    }
}

.label {
    font-family: var(--sub-tab-label-family);
    font-size: var(--sub-tab-label-size);
    font-weight: var(--sub-tab-label-weight);
    letter-spacing: var(--sub-tab-label-tracking);
    text-transform: var(--sub-tab-label-case);
    line-height: 1;
    white-space: nowrap;
    background-image: var(--_label-fill);
    background-clip: text;
}

.underline {
    align-self: stretch;
    height: var(--sub-tab-underline-height);
    background: var(--_underline);
}

.sub-tab:hover:not(.selected) {
    --_label: var(--sub-tab-label-hover);
    --_underline: var(--sub-tab-underline-hover);
}

.sub-tab.selected {
    --_label: var(--sub-tab-label-selected);
    --_label-fill: var(--sub-tab-label-fill-selected);
    --_underline: var(--sub-tab-underline-selected);

    cursor: default;
}

// The page's own text shadow is drawn behind the letters, so it shows through letters that are cut out of a fill
// and muddies them. The selected label carries its own.
.sub-tab.selected .label {
    text-shadow: var(--sub-tab-label-shadow-selected);
}
</style>
