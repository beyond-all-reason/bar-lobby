<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Modal v-if="connectionStore.isAuthenticated" v-model="isOpen" :title="t('lobby.navbar.serverStatus.connectTitle')">
        <div class="container flex-col gap-lg">
            <div>{{ t("lobby.navbar.serverStatus.connectBody") }}</div>
            <Button class="quick-play-button fullwidth" @click="onConnect">
                {{ t("lobby.navbar.serverStatus.connect") }}
            </Button>

            <Button class="quick-download-button fullwidth red" @click="onCancel">
                {{ t("lobby.navbar.serverStatus.cancel") }}
            </Button>
        </div>
    </Modal>
    <Modal v-else v-model="isOpen" :title="t('lobby.views.index.needToLogIn')">
        <div class="container flex-col gap-lg">
            <div>{{ t("lobby.views.index.needToLogInToAccess") }}</div>
            <Button class="quick-play-button fullwidth" @click="onlogIn">
                {{ t("lobby.views.index.login") }}
            </Button>

            <Button class="quick-download-button fullwidth red" @click="onCancel">
                {{ t("lobby.views.index.playOffline") }}
            </Button>
        </div>
    </Modal>
</template>

<script lang="ts" setup>
import { useTypedI18n } from "@renderer/i18n";
import Modal from "@renderer/components/common/Modal.vue";
import Button from "@renderer/components/controls/Button.vue";
import { computed } from "vue";
import { useRouter } from "vue-router";
import type { RouteLocationNormalized } from "vue-router";
import { connectionLogic } from "@renderer/logic/connection";
import { connectionStore } from "@renderer/store/connection.store";

const { t } = useTypedI18n();

const props = withDefaults(
    defineProps<{
        modelValue?: boolean;
        intendedRoute?: RouteLocationNormalized | null;
    }>(),
    { modelValue: false, intendedRoute: null }
);

const emit = defineEmits<{ (e: "update:modelValue", v: boolean): void }>();
const router = useRouter();

const isOpen = computed({
    get: () => props.modelValue,
    set: (v: boolean) => emit("update:modelValue", v),
});

function onlogIn() {
    isOpen.value = false;
    const redirect = props.intendedRoute?.fullPath ?? "/play";
    router.push({ path: "/", query: { login: "true", redirect } });
}
async function onConnect() {
    isOpen.value = false;
    try {
        await connectionLogic.goOnline();
    } catch (error) {
        // Surfaced through the server status, same as connecting from there.
        console.error("Could not connect", error);
    }
}
function onCancel() {
    isOpen.value = false;
}
</script>

<style lang="scss" scoped>
.container {
    width: 352px;
    gap: var(--space-xl);
}

.quick-download-button {
    align-self: center;
    font-family: var(--font-display);
    font-weight: var(--font-weight-bold);
    font-size: var(--font-size-24);
    padding: var(--space-md) var(--space-4xl);
    color: var(--text-primary);
    border: none;
    border-radius: var(--radius-sm);
    text-align: center;
    cursor: pointer;
    position: relative;
    overflow: hidden;
    transition:
        transform 0.3s ease,
        box-shadow 0.3s ease;
}

.quick-play-button {
    align-self: center;
    font-family: var(--font-display);
    font-weight: var(--font-weight-bold);
    font-size: var(--font-size-24);
    padding: var(--space-md) var(--space-4xl);
    color: var(--text-primary);
    background: linear-gradient(90deg, var(--accent-confirm), var(--accent-confirm-strong));
    border: none;
    border-radius: var(--radius-sm);
    box-shadow: 0 0 15px color-mix(in srgb, var(--accent-confirm) 40%, transparent);
    text-align: center;
    cursor: pointer;
    position: relative;
    overflow: hidden;
    transition:
        transform 0.3s ease,
        box-shadow 0.3s ease;
}

.quick-play-button:hover {
    box-shadow: 0 0 25px color-mix(in srgb, var(--accent-confirm) 60%, transparent);
}

.quick-play-button::before {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 200%;
    height: 200%;
    background: var(--surface-4);
    transform: translate(-50%, -50%) scale(0);
    border-radius: var(--radius-round);
    transition: transform 0.4s ease;
}

.quick-play-button:hover::before {
    box-shadow: 0 8px 15px color-mix(in srgb, var(--accent-confirm) 40%, transparent);
}
</style>
