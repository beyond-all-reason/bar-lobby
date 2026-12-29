<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <h4>{{ t("lobby.components.misc.initialSetup.selectAssetsPathDescription") }}</h4>
    <div class="path-selector">
        <Textbox :model-value="selectedPath" readonly />
        <Button @click="browse">{{ t("lobby.components.misc.initialSetup.browse") }}</Button>
    </div>
    <h4 v-if="unusable" class="failure">{{ t("lobby.components.misc.initialSetup.pathUnusable") }}</h4>
    <Button class="green" @click="confirm">{{ t("lobby.components.misc.initialSetup.continue") }}</Button>
</template>

<script lang="ts" setup>
import { onMounted, ref } from "vue";
import { pathsApi } from "@renderer/api/paths";
import Button from "@renderer/components/controls/Button.vue";
import Textbox from "@renderer/components/controls/Textbox.vue";
import { useTypedI18n } from "@renderer/i18n";

const { t } = useTypedI18n();
const emit = defineEmits<{ (event: "done"): void }>();

const selectedPath = ref("");
const unusable = ref(false);

onMounted(async () => {
    selectedPath.value = await pathsApi.getCurrentAssetsPath().catch(() => "");
});

async function browse() {
    try {
        const chosen = await pathsApi.selectFolder();
        if (chosen) {
            unusable.value = false;
            selectedPath.value = chosen;
        }
    } catch {
        unusable.value = true;
    }
}

async function confirm() {
    unusable.value = false;
    try {
        await pathsApi.changePath(selectedPath.value);
    } catch {
        unusable.value = true;

        return;
    }
    emit("done");
}
</script>

<style lang="scss" scoped>
.path-selector {
    display: flex;
    flex-direction: row;
    gap: var(--space-md);
    align-items: center;
    width: 500px;
    margin-bottom: var(--space-lg);

    .textbox {
        flex: 1;
    }
}

.failure {
    color: var(--accent-danger-text);
}
</style>
