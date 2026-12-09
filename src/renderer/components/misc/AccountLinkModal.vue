<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Modal :modelValue="flow.step !== 'idle'" :title="title" @update:modelValue="(open: boolean) => !open && accountLinkLogic.close()">
        <div class="account-link flex-col gap-md">
            <template v-if="flow.step === 'offer'">
                <div>{{ t("lobby.components.accountLink.offerBody") }}</div>
                <div class="account">
                    <img :src="brandingLogic.logoMark()" class="account-icon" />
                    <span class="account-name">{{ flow.localName }}</span>
                    <span class="account-tag">{{ t("lobby.components.accountLink.barTag") }}</span>
                </div>
                <div class="flex-row gap-md">
                    <Button class="fullwidth" @click="accountLinkLogic.answer(false)">{{
                        t("lobby.components.accountLink.offerLater")
                    }}</Button>
                    <Button class="fullwidth green" @click="accountLinkLogic.answer(true)">{{
                        t("lobby.components.accountLink.offerLink")
                    }}</Button>
                </div>
            </template>

            <div v-else-if="flow.step === 'signingIn'">{{ t("lobby.components.accountLink.signingInBody") }}</div>

            <template v-else-if="flow.step === 'confirm'">
                <div>{{ t("lobby.components.accountLink.confirmBody") }}</div>
                <!-- Both names are often the same, so each says which kind of account it is. -->
                <div class="account">
                    <Icon :icon="steamIcon" class="account-icon" height="28" />
                    <span class="account-name">{{ flow.candidates.steamName }}</span>
                    <span class="account-tag">{{ t("lobby.components.accountLink.steamTag") }}</span>
                </div>
                <div class="account">
                    <img :src="brandingLogic.logoMark()" class="account-icon" />
                    <span class="account-name">{{ flow.candidates.barName ?? t("lobby.components.accountLink.otherAccount") }}</span>
                    <span class="account-tag">{{ t("lobby.components.accountLink.barTag") }}</span>
                </div>
                <div class="flex-row gap-md">
                    <Button class="fullwidth" @click="accountLinkLogic.close()">{{ t("lobby.components.accountLink.cancel") }}</Button>
                    <Button class="fullwidth green" @click="accountLinkLogic.confirm()">{{
                        t("lobby.components.accountLink.confirm")
                    }}</Button>
                </div>
            </template>

            <div v-else-if="flow.step === 'linking'">{{ t("lobby.components.accountLink.linkingBody") }}</div>

            <template v-else-if="flow.step === 'done' || flow.step === 'failed'">
                <div>{{ flow.step === "done" ? t("lobby.components.accountLink.doneBody") : t(flow.message) }}</div>
                <Button class="fullwidth" @click="accountLinkLogic.close()">{{ t("lobby.components.accountLink.close") }}</Button>
            </template>
        </div>
    </Modal>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import { Icon } from "@iconify/vue";
import steamIcon from "@iconify-icons/mdi/steam";
import Modal from "@renderer/components/common/Modal.vue";
import Button from "@renderer/components/controls/Button.vue";
import { useTypedI18n } from "@renderer/i18n";
import { accountLinkLogic } from "@renderer/logic/account-link";
import { brandingLogic } from "@renderer/logic/branding";
import { accountLinkStore } from "@renderer/store/account-link.store";

const { t } = useTypedI18n();

const flow = computed(() => accountLinkStore.flow);

const title = computed(() => {
    switch (flow.value.step) {
        case "offer":
            return t("lobby.components.accountLink.offerTitle");
        case "signingIn":
            return t("lobby.components.accountLink.signingInTitle");
        case "linking":
            return t("lobby.components.accountLink.linkingTitle");
        case "done":
            return t("lobby.components.accountLink.doneTitle");
        case "failed":
            return t("lobby.components.accountLink.failedTitle");
        default:
            return t("lobby.components.accountLink.confirmTitle");
    }
});
</script>

<style lang="scss" scoped>
.account-link {
    max-width: 480px;
}

.account {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    background: rgba(255, 255, 255, 0.05);
    border-radius: 4px;
}

.account-icon {
    width: 28px;
    height: 28px;
    flex-shrink: 0;
}

.account-name {
    flex: 1;
    font-weight: bold;
}

.account-tag {
    font-size: 0.8em;
    padding: 2px 8px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.1);
    opacity: 0.8;
}
</style>
