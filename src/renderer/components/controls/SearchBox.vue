<!--
SPDX-FileCopyrightText: 2023 Giannis Koutsaftakis
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div v-bind="attrsStyles" class="search-input-wrapper">
        <slot name="prepend"></slot>
        <slot v-if="searchIcon" name="search-icon">
            <i class="search-icon search"></i>
        </slot>
        <slot name="prepend-inner"></slot>
        <input
            ref="inputRef"
            type="search"
            data-search-input="true"
            :value="modelValue"
            v-bind="attrsWithoutStyles"
            @input="onInput"
            @focus="hasFocus = true"
            @blur="hasFocus = false"
            @keydown="onKeydown"
        />
        <slot name="append"></slot>
        <slot v-if="showClearIcon" name="clear-icon" :clear="clear">
            <button class="search-icon clear" aria-label="Clear" @mousedown="clear" @keydown.space.enter="clear"></button>
        </slot>
        <slot name="append-outer"></slot>
    </div>
</template>

<script lang="ts">
/*
 * This component is copied wholesale from https://github.com/kouts/vue-search-input
 * It doesn't work out of the box and the types were messed up, since it was just one file it was
 * easiest to just copy and clean up. MIT license, so safe to do.
 */
import { computed, defineComponent, onBeforeUnmount, PropType, ref } from "vue";

export const fieldType = ["search", "text"];
export type FieldType = (typeof fieldType)[number];
function filterObject(obj: { [key: string]: unknown }, properties: (string | number)[], remove = true) {
    const res: { [key: string]: unknown } = {};
    Object.keys(obj).forEach((objAttr) => {
        const condition = remove ? properties.indexOf(objAttr) === -1 : properties.indexOf(objAttr) >= 0;
        if (condition) {
            res[objAttr] = obj[objAttr];
        }
    });
    return res;
}
function defaultBoolean(val = true) {
    return { type: Boolean, default: val };
}
export default defineComponent({
    inheritAttrs: false,
    props: {
        type: {
            type: String as PropType<FieldType>,
            default: "search",
            validator: (prop: FieldType) => fieldType.includes(prop),
        },
        modelValue: {
            type: String,
            default: "",
        },
        wrapperClass: {
            type: String,
            default: "search-input-wrapper",
        },
        searchIcon: defaultBoolean(),
        clearIcon: defaultBoolean(),
        clearOnEsc: defaultBoolean(),
        blurOnEsc: defaultBoolean(),
        selectOnFocus: defaultBoolean(),
    },
    emits: ["update:modelValue"],
    setup(props, { emit, attrs }) {
        const hasFocus = ref(false);
        const inputRef = ref<null | HTMLInputElement>(null);
        const attrsWithoutStyles = computed(() => filterObject(attrs, ["class", "style"]));
        const attrsStyles = computed(() => {
            const res = filterObject(attrs, ["class", "style"], false);
            if (!res.class) res.class = props.wrapperClass;
            return res;
        });
        const showClearIcon = computed(() => !!(props.clearIcon && props.modelValue.length > 0));
        let debounceTimer: ReturnType<typeof setTimeout> | undefined;

        function cancelDebounce() {
            if (debounceTimer !== undefined) {
                clearTimeout(debounceTimer);
                debounceTimer = undefined;
            }
        }

        function clear() {
            cancelDebounce();
            if (inputRef.value) {
                inputRef.value.value = "";
            }
            emit("update:modelValue", "");
        }

        function onInput(e: Event) {
            const value = (e.target as HTMLInputElement).value;
            cancelDebounce();
            debounceTimer = setTimeout(() => {
                debounceTimer = undefined;
                emit("update:modelValue", value);
            }, 200);
        }

        onBeforeUnmount(cancelDebounce);

        function onKeydown(e: KeyboardEvent) {
            if (e.defaultPrevented) return; // Some components might handle this already
            if (e.key === "Escape" && props.clearOnEsc) {
                e.preventDefault();
                clear();
                if (props.blurOnEsc) {
                    inputRef.value?.blur();
                }
            }
        }
        return {
            inputRef,
            hasFocus,
            clear,
            onInput,
            onKeydown,
            attrsStyles,
            attrsWithoutStyles,
            showClearIcon,
        };
    },
});
</script>

<style lang="scss" scoped>
$input-color: var(--text-secondary);
$input-background: var(--surface-1);
$icon-color: $input-color;
$active-color: var(--text-primary);
.search-input-wrapper {
    position: relative;
    flex-shrink: 0;

    input[data-search-input="true"] {
        display: block;
        width: 100%;
        padding: var(--space-sm) var(--space-xl) var(--space-sm) var(--space-4xl);
        font-size: var(--font-size-20);
        color: $input-color;
        background-color: $input-background;
        border: 1px solid var(--line-strong);
        transition-property: border-color, padding, max-width;
        transition-duration: 0.25s;
        transition-timing-function: ease-in-out;
        &:focus {
            background-color: var(--surface-1);
            border-color: $active-color;
            box-shadow: none;
        }
    }

    .search-icon {
        position: absolute;
        &.search {
            color: $icon-color;
            left: 14px;
            bottom: 14px;
            box-sizing: border-box;
            display: block;
            width: 16px;
            height: 16px;
            border: 2px solid;
            border-radius: var(--radius-round);
            margin-left: calc(-1 * var(--space-sm));
            margin-top: calc(-1 * var(--space-sm));
        }
        &.search::after {
            color: var(--text-muted);
            content: "";
            display: block;
            box-sizing: border-box;
            position: absolute;
            border-radius: var(--radius-sm);
            width: 2px;
            height: 7px;
            background: $icon-color;
            transform: rotate(-45deg);
            top: 11px;
            left: 12px;
        }
        &.clear {
            right: 8px;
            bottom: 8px;
            cursor: pointer;
            z-index: 10;
            box-sizing: border-box;
            display: block;
            width: 24px;
            height: 24px;
            border: 2px solid transparent;
            border-radius: var(--radius-pill);
            background: none;
            padding: 0;
            outline: none;
            &:focus {
                background: var(--surface-1);
            }
        }
        &.clear::after,
        &.clear::before {
            content: "";
            display: block;
            box-sizing: border-box;
            position: absolute;
            width: 16px;
            height: 2px;
            background: $icon-color;
            transform: rotate(45deg);
            border-radius: var(--radius-md);
            top: 9px;
            left: 2px;
        }
        &.clear::after {
            transform: rotate(-45deg);
        }
    }
}

/* Fix the X appearing in search field on Chrome and IE */
input[type="search"]::-ms-clear {
    display: none;
    width: 0;
    height: 0;
}
input[type="search"]::-ms-reveal {
    display: none;
    width: 0;
    height: 0;
}

input[type="search"]::-webkit-search-decoration,
input[type="search"]::-webkit-search-cancel-button,
input[type="search"]::-webkit-search-results-button,
input[type="search"]::-webkit-search-results-decoration {
    display: none;
}
</style>
