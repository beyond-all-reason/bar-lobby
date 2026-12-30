<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="document">
        <div v-if="document.acceptedVersion && !isAccepted(document)" class="note">{{ t("lobby.components.misc.legal.updated") }}</div>
        <div v-if="shown.locale !== locale" class="note">{{ t("lobby.components.misc.legal.otherLanguage") }}</div>
        <!-- Keyed so that the next document starts at its top. -->
        <div :key="document.id" class="scroll">
            <LegalText :source="shown.text" />
        </div>
        <div v-if="failure" class="failure">{{ t(failure) }}</div>
        <div class="buttons">
            <slot :busy="busy" />
            <UiButton type="action" size="small" :disabled="busy" @click="accept">{{ t("lobby.components.misc.legal.accept") }}</UiButton>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed, ref } from "vue";
import UiButton from "@renderer/components/ui/UiButton.vue";
import LegalText from "@renderer/components/setup/LegalText.vue";
import { type TranslationKey, useTypedI18n } from "@renderer/i18n";
import { legalLogic } from "@renderer/logic/legal";
import { isAccepted, type LegalDocument, legalText } from "@shared/legal";

const { t, locale } = useTypedI18n();

const props = defineProps<{ document: LegalDocument }>();
const emit = defineEmits<{ (event: "done"): void }>();

const shown = computed(() => legalText(props.document, locale.value));
const busy = ref(false);
const failure = ref<TranslationKey>();

async function run(action: () => Promise<TranslationKey | undefined>) {
    busy.value = true;
    failure.value = await action();
    busy.value = false;
    if (!failure.value) emit("done");
}

const accept = () => run(() => legalLogic.accept(props.document, shown.value.locale));

defineExpose({ postpone: () => run(() => legalLogic.postpone(props.document)) });
</script>

<style lang="scss" scoped>
.document {
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
    width: min(800px, 80vw);
    min-height: 0;
}

.scroll {
    display: block;
    height: 50vh;
    overflow-y: auto;
    padding: var(--space-lg) var(--space-xl);
    background: var(--scrim-3);
    border: 1px solid var(--line-strong);
}

.note {
    color: var(--state-limited);
}

.failure {
    color: var(--accent-danger-text);
}

.buttons {
    display: flex;
    flex-direction: row;
    justify-content: center;
    gap: var(--space-md);
}
</style>
