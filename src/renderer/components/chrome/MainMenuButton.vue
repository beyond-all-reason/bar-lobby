<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
A main menu entry of the bottom bar: a text label over an underline. States: default, hover and selected.
Structure only; every value is a token.
-->

<template>
    <button class="main-menu-button" :class="{ selected }" type="button" :disabled="disabled" :aria-current="selected ? 'page' : undefined">
        <span class="label"><slot /></span>
        <span class="underline" aria-hidden="true"></span>
    </button>
</template>

<script lang="ts" setup>
withDefaults(defineProps<{ selected?: boolean; disabled?: boolean }>(), { selected: false, disabled: false });
</script>

<style lang="scss" scoped>
.main-menu-button {
    --_label: var(--main-menu-label);
    --_label-fill: none;
    --_underline: var(--main-menu-underline);

    display: inline-flex;
    flex-direction: column;
    justify-content: center;
    gap: var(--main-menu-gap);
    height: 100%;
    margin: 0;
    padding: 0 var(--main-menu-pad-x);
    border: 0;
    background: none;
    color: var(--_label);
    cursor: pointer;
}

.label {
    font-family: var(--main-menu-label-family);
    font-size: var(--main-menu-label-size);
    font-weight: var(--main-menu-label-weight);
    letter-spacing: var(--main-menu-label-tracking);
    text-transform: var(--main-menu-label-case);
    white-space: nowrap;
    background-image: var(--_label-fill);
    background-clip: text;
}

.underline {
    align-self: stretch;
    height: var(--main-menu-underline-height);
    background: var(--_underline);
}

.main-menu-button:disabled {
    opacity: var(--main-menu-disabled-opacity);
    cursor: default;
}

.main-menu-button:hover:not(.selected, :disabled) {
    --_label: var(--main-menu-label-hover);
    --_underline: var(--main-menu-underline-hover);
}

// A skin can cut the letters out of a gradient: it sets the fill and makes the selected label colour transparent.
.main-menu-button.selected {
    --_label: var(--main-menu-label-selected);
    --_label-fill: var(--main-menu-label-fill-selected);
    --_underline: var(--main-menu-underline-selected);

    cursor: default;
}

// The page's own text shadow is drawn behind the letters, so it shows through letters that are cut out of a fill
// and muddies them. The selected label carries its own.
.main-menu-button.selected .label {
    text-shadow: var(--main-menu-label-shadow-selected);
}
</style>
