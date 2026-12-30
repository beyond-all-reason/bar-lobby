<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!-- Asks for whatever `steps` holds, in order, and is done after the last. -->
<template>
    <div class="wizard">
        <h1>{{ title }}</h1>
        <div v-if="steps.length > 1" class="progress">
            {{ t("lobby.components.misc.firstLaunch.progress", { step: index + 1, total: steps.length }) }}
        </div>

        <PreferencesStep v-if="step?.kind === 'preferences'" @done="next" />
        <LegalDocumentView v-else-if="document" :key="document.id" ref="documentView" :document="document" @done="next">
            <template #default="{ busy }">
                <Button v-if="LEGAL_DOCUMENTS[document.id].requiredFor === 'client'" class="red" :disabled="busy" @click="quit">{{
                    t("lobby.components.misc.initialSetup.quitToDesktop")
                }}</Button>
                <Button v-else :disabled="busy" @click="documentView?.postpone()">{{ t("lobby.components.misc.legal.notNow") }}</Button>
            </template>
        </LegalDocumentView>
        <template v-else-if="step?.kind === 'documentsFailed'">
            <h4 class="failure">{{ t("lobby.logic.legal.failures.loadFailed") }}</h4>
            <div class="buttons">
                <Button class="red" @click="quit">{{ t("lobby.components.misc.initialSetup.quitToDesktop") }}</Button>
                <UiButton type="action" size="small" :disabled="retrying" @click="retry">{{
                    t("lobby.components.misc.initialSetup.retry")
                }}</UiButton>
            </div>
        </template>
        <LinkAccountStep v-else-if="step?.kind === 'linkAccount'" @done="next" />
        <GameFolderStep v-else-if="step?.kind === 'gameFolder'" @done="next" />

        <div v-if="index > 0" class="back" @click="index--">{{ t("lobby.components.misc.firstLaunch.back") }}</div>
    </div>
</template>

<script lang="ts" setup>
import { computed, ref } from "vue";
import Button from "@renderer/components/controls/Button.vue";
import UiButton from "@renderer/components/ui/UiButton.vue";
import GameFolderStep from "@renderer/components/setup/GameFolderStep.vue";
import LinkAccountStep from "@renderer/components/setup/LinkAccountStep.vue";
import LegalDocumentView from "@renderer/components/setup/LegalDocumentView.vue";
import PreferencesStep from "@renderer/components/setup/PreferencesStep.vue";
import { useTypedI18n } from "@renderer/i18n";
import { firstLaunchLogic, type FirstLaunchStep } from "@renderer/logic/first-launch";
import { legalLogic } from "@renderer/logic/legal";
import { legalStore } from "@renderer/store/legal.store";
import { LEGAL_DOCUMENTS, type LegalDocument } from "@shared/legal";

const { t } = useTypedI18n();

const props = defineProps<{ steps: FirstLaunchStep[] }>();
const emit = defineEmits<{ (event: "done"): void }>();

// Kept as they were at the start, so the count holds while answers come in.
const steps = ref([...props.steps]);
const index = ref(0);
const step = computed<FirstLaunchStep | undefined>(() => steps.value[index.value]);
const documentView = ref<InstanceType<typeof LegalDocumentView>>();

const document = computed(() => {
    const current = step.value;

    return current?.kind === "document"
        ? (legalStore.documents?.find(({ id }) => id === current.id) as LegalDocument | undefined)
        : undefined;
});

const title = computed(() => {
    if (document.value) return t(`lobby.components.misc.legal.titles.${document.value.id}`);

    return t(
        step.value?.kind === "linkAccount" ? "lobby.components.misc.firstLaunch.linkTitle" : "lobby.components.misc.initialSetup.title"
    );
});

function next() {
    let following = index.value + 1;
    // Signing in needs every document, so putting one off leaves it out.
    if (steps.value[following]?.kind === "linkAccount" && !legalLogic.allAccepted()) following++;
    if (following >= steps.value.length) {
        emit("done");
    } else {
        index.value = following;
    }
}

const retrying = ref(false);

async function retry() {
    retrying.value = true;
    const failure = await legalLogic.load();
    retrying.value = false;
    if (failure) return;

    steps.value.splice(index.value, 1, ...firstLaunchLogic.documentSteps());
    if (index.value >= steps.value.length) emit("done");
}

function quit() {
    window.close();
}
</script>

<style lang="scss" scoped>
.wizard {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-md);
}

.progress {
    opacity: 0.6;
}

.failure {
    color: var(--accent-danger-text);
}

.buttons {
    display: flex;
    flex-direction: row;
    gap: var(--space-md);
}

.back {
    opacity: 0.5;
    &:hover {
        opacity: 1;
    }
}
</style>
