<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Modal
        :modelValue="document !== undefined"
        :title="document && t(`lobby.components.misc.legal.titles.${document.id}`)"
        @update:modelValue="(open: boolean) => !open && legalLogic.declineForOnline()"
    >
        <div class="flex-col gap-md">
            <div>{{ t("lobby.components.misc.legal.neededOnline") }}</div>
            <LegalDocumentView v-if="document" :key="document.id" v-slot="{ busy }" :document="document">
                <Button :disabled="busy" @click="legalLogic.declineForOnline()">{{ t("lobby.components.misc.legal.notNow") }}</Button>
            </LegalDocumentView>
        </div>
    </Modal>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import Modal from "@renderer/components/common/Modal.vue";
import Button from "@renderer/components/controls/Button.vue";
import LegalDocumentView from "@renderer/components/setup/LegalDocumentView.vue";
import { useTypedI18n } from "@renderer/i18n";
import { legalLogic } from "@renderer/logic/legal";
import { legalStore } from "@renderer/store/legal.store";

const { t } = useTypedI18n();

// The next one left follows each acceptance, until there are none and going online carries on.
const document = computed(() => (legalStore.askingForOnline ? legalLogic.unaccepted()[0] : undefined));
</script>
