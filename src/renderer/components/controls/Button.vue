<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Control class="button" :class="[{ active }, $attrs.class]" :style="$attrs.style" :disabled="disabled" @click="onClick">
        <PrimeVueButton v-bind="$attrs">
            <slot />
        </PrimeVueButton>
    </Control>
</template>

<script lang="ts">
export default {
    inheritAttrs: false,
};
</script>

<script lang="ts" setup>
// https://primevue.org/button

import PrimeVueButton, { ButtonProps } from "primevue/button";
import { computed } from "vue";

import Control from "@renderer/components/controls/Control.vue";
import { useRouter } from "vue-router";

export interface Props extends /* @vue-ignore */ ButtonProps {
    to?: string;
    disabled?: boolean;
}

const props = defineProps<Props>();
const router = useRouter();
const active = computed(() => props?.to && router.currentRoute.value.path.includes(props.to));
async function onClick() {
    if (props.to && router.currentRoute.value.path !== props.to) {
        await router.push(props.to);
    }
}
</script>

<style lang="scss" scoped>
.button {
    padding: 0;
    align-self: unset;
    &.inline {
        align-self: flex-start;
    }
    &:not(.slim) {
        .p-button {
            min-height: 33px;
        }
    }
    &.slim {
        min-height: unset;
        align-self: center;
        border-radius: var(--radius-sm);
        font-size: var(--font-size-14);
        font-weight: var(--font-weight-light);
    }
}
.p-button {
    width: 100%;
    height: 100%;
    display: flex;
    justify-content: center;
    padding: 0 var(--space-md);
}

$btnColors: (
    "blue": var(--accent-info),
    "red": var(--accent-danger),
    "green": var(--accent-confirm),
    "yellow": var(--accent-primary),
    "purple": var(--state-choice),
    "orange": var(--state-limited),
    "black": var(--bg),
    "white": var(--text-primary),
    "gray": var(--text-muted),
);

@each $colorKey, $color in $btnColors {
    .control.#{$colorKey} {
        background-color: color-mix(in srgb, #{$color} 60%, transparent);
        border-color: var(--line-strong);
        box-shadow:
            1px 1px 3px var(--shadow-1),
            inset 0 -17px 0 var(--shadow-1);
        &:hover {
            background-color: color-mix(in srgb, #{$color} 80%, transparent);
            box-shadow:
                1px 1px 3px var(--shadow-1),
                inset 0 -17px 0 var(--shadow-1);
        }
    }
}
</style>
