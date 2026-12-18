<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="container">
        <div v-if="filteredOptions != null" class="optionsContainer">
            <div
                v-for="(option, index) in filteredOptions"
                :key="index"
                :class="{ selected: keyboardSelectionIndex === index }"
                @click="clickOption(option)"
            >
                <b class="suggestion">{{ option.suggestion }}</b>
                <p v-if="option.description != null" class="description">{{ option.description }}</p>
            </div>
        </div>
        <Textbox
            id="textInput"
            :value="modelValue"
            @input="$emit('update:modelValue', $event.target.value)"
            @keydown.up.prevent.stop="changeKeyboardSelection(-1)"
            @keydown.down.prevent.stop="changeKeyboardSelection(1)"
        />
    </div>
</template>
<script lang="ts" setup>
import type { Ref } from "vue";
import { onMounted, ref, watch } from "vue";

import Textbox from "@renderer/components/controls/Textbox.vue";
import AutoSuggestionOption from "@renderer/utils/auto-suggestion-option";

const props = defineProps<{
    modelValue: string;
    options: AutoSuggestionOption[];
}>();
const emit = defineEmits(["update:modelValue", "update-selection", "exact-match"]);

const originalOptions: Ref<AutoSuggestionOption[]> = ref(props.options);
const filteredOptions: Ref<AutoSuggestionOption[] | null> = ref(null);
const keyboardSelectionIndex: Ref<number | null> = ref(0);

onMounted(() => {
    updateOriginalOptions(props.options);
});

watch(
    () => props.modelValue,
    (newValue) => {
        updateKeyboardSelectionIndex(null);

        if (newValue == "") {
            filteredOptions.value = null;
            return;
        }

        const lower = newValue.toLowerCase();
        filteredOptions.value = originalOptions.value.filter(
            (option) => option.suggestion.startsWith(lower) && option.suggestion !== lower
        );

        originalOptions.value.forEach((option) => {
            if (option.suggestion === lower) {
                emit("update-selection", option.replaceSuggestion ?? option.suggestion);
            }
        });
    }
);

watch(
    () => props.options,
    (newOptions) => {
        updateOriginalOptions(newOptions);
    }
);

function updateOriginalOptions(options: AutoSuggestionOption[]) {
    originalOptions.value = options.map((v) => {
        return {
            suggestion: v.suggestion.toLowerCase(),
            description: v.description,
            replaceSuggestion: v.replaceSuggestion,
        };
    });
}

function clickOption(option: AutoSuggestionOption) {
    const newValue = option.replaceSuggestion ?? option.suggestion;
    emit("update:modelValue", newValue);
    updateKeyboardSelectionIndex(null);

    // Refocus on the input so that users can key "enter" right after selecting an auto-suggestion.
    document.getElementById("textInput")?.focus();
}

function changeKeyboardSelection(direction: 1 | -1) {
    if (filteredOptions.value == null) {
        updateKeyboardSelectionIndex(null);
        return;
    }

    let tmpSelectionIndex = (keyboardSelectionIndex.value ?? filteredOptions.value.length) + direction;

    if (tmpSelectionIndex >= filteredOptions.value.length) {
        tmpSelectionIndex = filteredOptions.value.length - 1;
    }
    if (tmpSelectionIndex < 0) {
        tmpSelectionIndex = 0;
    }

    updateKeyboardSelectionIndex(tmpSelectionIndex);
}

function updateKeyboardSelectionIndex(newSelectionIndex: null | number) {
    keyboardSelectionIndex.value = newSelectionIndex;
    let newSelection: string | null = null;
    if (filteredOptions.value != null && keyboardSelectionIndex.value != null) {
        const autosuggestion = filteredOptions.value[keyboardSelectionIndex.value];
        newSelection = autosuggestion.replaceSuggestion ?? autosuggestion.suggestion;
    }
    emit("update-selection", newSelection);
}
</script>
<style lang="scss" scoped>
.optionsContainer {
    position: absolute;
    z-index: 99;
    bottom: 100%;
    left: 0;
    right: 0;
}
.optionsContainer div {
    padding: var(--space-md);
    cursor: pointer;
    background-color: var(--bg);
    border-bottom: 1px solid var(--text-primary);
}
.optionsContainer div:hover,
.optionsContainer .selected {
    color: var(--text-inverse);
    background-color: var(--surface-inverse);
}
.container {
    position: relative;
    display: inline-block;
}
.suggestion {
    font-size: var(--font-size-16);
}
.description {
    font-size: var(--font-size-12);
}
</style>
