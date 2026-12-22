<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
One setting of a development panel on one line: its name at the left, then the client's own Range control, made slim:
a slider and the number box at the right. What the setting does is said when the pointer rests on its name, not on a
line of its own, so a panel of these can be read without scrolling. A setting that is not as its file has it is
marked by its name.

Whatever else is put on the row (a data- attribute, say) is passed on to the Range control.
-->

<template>
    <div class="setting-row" :class="{ changed }">
        <span v-tooltip:[tipAt]="tip" class="name">{{ name }}</span>
        <Range
            v-bind="$attrs"
            :modelValue="modelValue"
            :min="min"
            :max="max"
            :step="step"
            :commitOnRelease="commitOnRelease"
            @preview="(to: number | number[]) => typeof to === 'number' && emit('preview', to)"
            @update:modelValue="(to: number | number[]) => typeof to === 'number' && emit('update:modelValue', to)"
        />
    </div>
</template>

<script lang="ts" setup>
import vTooltip from "primevue/tooltip";
import { computed } from "vue";
import Range from "@renderer/components/controls/Range.vue";

defineOptions({ inheritAttrs: false });

const props = defineProps<{
    name: string;
    /** What the setting does: shown when the pointer rests on the name. */
    hint?: string;
    modelValue: number;
    min: number;
    max: number;
    step: number;
    /** Whether the setting is not as its file has it. */
    changed?: boolean;
    /** Hand over a value only when the slider is let go, and say `preview` as it moves. */
    commitOnRelease?: boolean;
    /** Which side of the name the hint opens on: the side away from the window's edge the panel is at. */
    hintSide?: "left" | "right" | "top" | "bottom";
}>();
const emit = defineEmits<{ "update:modelValue": [to: number]; preview: [to: number] }>();

const tipAt = computed(() => ({ position: props.hintSide ?? "right" }));
const tip = computed(() => (props.hint ? { value: props.hint, class: "scene-dev-tip" } : undefined));
</script>

<style lang="scss" scoped>
// A panel may set --setting-name-width for the names it has.
.setting-row {
    display: grid;
    grid-template-columns: var(--setting-name-width, 42%) minmax(0, 1fr);
    align-items: center;
    gap: 6px;
    height: 24px;
}

.name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--text-secondary);
    cursor: default;
    &:hover {
        color: var(--text-primary);
    }
}

// A setting that is not as its file has it.
.changed .name {
    color: var(--text-primary);
    font-weight: var(--font-weight-semibold);
}

// The client's Range control, slimmed to the row: the same parts and colours, less room round each.
.setting-row :deep(.range) {
    height: 22px;
    min-width: 0;
    .p-slider {
        flex: 1 1 auto;
        width: auto;
        min-width: 0;
        margin: 0 9px;
        &.p-slider-horizontal {
            height: 3px;
        }
        .p-slider-handle {
            width: 11px;
            height: 11px;
            margin: 0;
        }
    }
    .p-inputwrapper {
        height: 100%;
        padding: 0 3px;
    }
    // Room for a number such as 0.006 or 2050.
    .p-inputtext {
        width: 6ch;
        height: 100%;
        padding: 0;
        font-size: var(--font-size-12);
        text-align: right;
    }
}
</style>

<style lang="scss">
// The hint is put on the page's body by the tooltip, outside the panel: narrower and smaller than the client's usual.
.p-tooltip.scene-dev-tip {
    max-width: 300px;
    font-size: var(--font-size-12);
    line-height: 1.35;
}
</style>
