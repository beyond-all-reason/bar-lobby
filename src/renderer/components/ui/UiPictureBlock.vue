<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
A captioned picture. The picture is the default slot; `picture` is a note shown in the middle when there is none. The
block takes its size from where it is placed.

- `heading`: the small word above the picture.
- `label`: the chip in the bottom right corner.
- `caption`: a line inside the bottom left.

Structure only; every value is a token.
-->

<template>
    <figure class="ui-picture-block">
        <figcaption v-if="heading" class="heading">{{ heading }}</figcaption>
        <div class="picture">
            <slot />
            <span v-if="picture" class="note">{{ picture }}</span>
            <span v-if="caption" class="caption">{{ caption }}</span>
            <span v-if="label" class="label">{{ label }}</span>
        </div>
    </figure>
</template>

<script lang="ts" setup>
withDefaults(defineProps<{ heading?: string; label?: string; caption?: string; picture?: string }>(), {
    heading: "",
    label: "",
    caption: "",
    picture: "",
});
</script>

<style lang="scss" scoped>
.ui-picture-block {
    display: flex;
    flex-direction: column;
    gap: var(--picture-heading-gap);
    margin: 0;
    font-family: var(--picture-font);
    line-height: normal;
}

.heading {
    font-size: var(--picture-heading-size);
    font-weight: var(--picture-heading-weight);
    letter-spacing: var(--picture-heading-tracking);
    color: var(--picture-heading);
    text-transform: uppercase;
}

.picture {
    position: relative;
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 0;
    border: var(--picture-edge-width) solid var(--picture-edge);
    background: var(--picture-fill);
}

.note {
    font-size: var(--picture-note-size);
    color: var(--picture-note);
}

.caption,
.label {
    position: absolute;
    text-transform: uppercase;
}

.caption {
    left: var(--picture-caption-inset);
    bottom: var(--picture-caption-inset);
    font-size: var(--picture-caption-size);
    font-weight: var(--picture-label-weight);
    letter-spacing: var(--picture-label-tracking);
    color: var(--picture-caption);
}

.label {
    right: var(--picture-label-inset);
    bottom: var(--picture-label-inset);
    padding: var(--picture-label-pad-y) var(--picture-label-pad-x);
    background: var(--picture-label-fill);
    font-size: var(--picture-label-size);
    font-weight: var(--picture-label-weight);
    letter-spacing: var(--picture-label-tracking);
    color: var(--picture-label);
}
</style>
