<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
A key hint: the small outlined chip that names a key beside what it does. The hint is a label, not a control.
Structure only; every value is a token.
-->

<template>
    <kbd class="ui-key-hint"><slot /></kbd>
</template>

<style lang="scss" scoped>
.ui-key-hint {
    display: inline-flex;
    padding: var(--key-hint-pad-y) var(--key-hint-pad-x);
    border: var(--key-hint-edge-width) solid var(--key-hint-edge);
    border-radius: var(--key-hint-radius);
    font-family: var(--key-hint-font);
    font-size: var(--key-hint-size);
    font-weight: var(--key-hint-weight);
    line-height: normal;
    color: var(--key-hint-label);
    white-space: nowrap;
}
</style>
