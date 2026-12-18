<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Teleport v-if="isLoaded" to="#wrapper">
        <form v-if="isOpen" ref="form" class="container" :class="{ scrim: isBaseModal }" @submit.prevent="onSubmit">
            <Panel id="modal" class="modal-panel" v-bind="$attrs">
                <template #header>
                    <div class="title">
                        <slot name="title">
                            {{ title }}
                        </slot>
                    </div>
                    <div class="close" @click="close" @mouseenter="sound">
                        <Icon :icon="closeThick" height="23" />
                    </div>
                </template>
                <slot />
                <template #footer>
                    <slot name="footer"></slot>
                </template>
            </Panel>
        </form>
    </Teleport>
</template>

<script lang="ts">
export default {
    inheritAttrs: false,
};
</script>

<script lang="ts" setup>
import { Icon } from "@iconify/vue";
import closeThick from "@iconify-icons/mdi/close-thick";
import { nextTick, onMounted, Ref, ref, toRef, watch } from "vue";

import Panel from "@renderer/components/common/Panel.vue";
import { audioApi } from "@renderer/audio/audio";
import { onKeyDown } from "@vueuse/core";
import { useModalStack } from "@renderer/composables/useModalStack";

export type PanelProps = InstanceType<typeof Panel>["$props"];
export interface ModalProps extends /* @vue-ignore */ PanelProps {
    modelValue?: boolean;
    title?: string;
}

const isLoaded = ref(false);
onMounted(() => {
    isLoaded.value = true;
});

const props = withDefaults(defineProps<ModalProps>(), {
    modelValue: false,
    title: undefined,
    is: "div",
    activeTab: 0,
});

const emits = defineEmits<{
    (event: "update:modelValue", open: boolean): void;
    (event: "submit", data: Record<string, unknown>): Promise<boolean | string>;
    (event: "open"): void;
    (event: "close"): void;
}>();

const form: Ref<HTMLFormElement | null> = ref(null);
const isOpen = toRef(props, "modelValue");
const { isBottom: isBaseModal, isTop } = useModalStack(isOpen);

defineExpose({
    open: () => emits("update:modelValue", true),
    close: () => emits("update:modelValue", false),
});

function close() {
    emits("update:modelValue", false);
}

watch(isOpen, (open) => {
    if (open) {
        nextTick(() => form.value?.querySelector("input")?.focus());
        emits("open");
    } else {
        emits("close");
    }
});

// Every modal listens on document, so stopPropagation() can't keep the others from hearing the
// same keypress. Only the top one acts; the stack changes after the parent updates modelValue,
// so the one underneath still isn't on top while this event is being handled.
onKeyDown(
    "Escape",
    (e) => {
        if (isOpen.value && isTop.value) {
            e.preventDefault();
            e.stopPropagation();
            close();
        }
    },
    { target: document }
);

// Only fires for a button marked type="submit", or Enter from a single line input. Anything that
// wants Enter to send the form has to say so.
async function onSubmit() {
    const data: Record<string, unknown> = {};

    if (!form.value?.elements) {
        return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fields = Array.from(form.value.elements) as any;
    for (const field of fields) {
        if (field.name !== undefined && field.value !== undefined) {
            data[field.name] = field.value;
        }
    }
    await emits("submit", data);
}

function sound() {
    return audioApi.play("button-hover");
}
</script>

<style lang="scss" scoped>
@use "@renderer/styles/_mixins.scss" as *;
.container {
    @include fullsize;
    -webkit-app-region: no-drag;
    left: 0;
    top: 0;
    z-index: 5;
    justify-content: center;
    align-items: center;
    &.scrim {
        background-color: var(--scrim-2);
        backdrop-filter: blur(2px);
    }
}
.modal-panel {
    flex-grow: 0;
    background: var(--scrim-3);
}
.title {
    padding: var(--space-sm) var(--space-md);
    flex-grow: 1;
    text-transform: capitalize;
    font-weight: var(--font-weight-semibold);
}
.close {
    display: flex;
    margin-left: auto;
    padding: var(--space-sm) var(--space-md);
    &:hover {
        background: color-mix(in srgb, var(--accent-danger) 60%, transparent);
    }
}
.modal-enter-active,
.modal-leave-active {
    transition: 0.2s ease-in-out;
    .modal {
        transition: 0.2s ease-in-out;
    }
}
.modal-enter-from,
.modal-leave-to {
    opacity: 0;
    .modal {
        transform: translateY(-20px);
    }
}
</style>
