<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<route lang="json5">
{ meta: { empty: true, blurBg: true, scene: "home", transition: { name: "fade" } } }
</route>

<template>
    <div class="container">
        <img ref="logo" class="logo" :src="brandingLogic.logoFull()" />
        <Transition mode="out-in" name="fade">
            <div v-if="connecting">
                <div class="relative">
                    <Loader></Loader>
                </div>
                <Transition :appear="true" name="delayed-fade">
                    <button class="go-back-button" @click="abort">{{ t("lobby.views.index.goBack") }}</button>
                </Transition>
            </div>
            <div v-else class="buttons-container">
                <button class="login-button" @click="login">{{ t("lobby.views.index.login") }}</button>
                <div v-if="error" class="txt-error">{{ error }}</div>
                <div class="play-offline" @click="playOffline">{{ t("lobby.views.index.playOffline") }}</div>
            </div>
        </Transition>
    </div>
</template>

<script lang="ts" setup>
import { onActivated, ref, watch } from "vue";
import { type TranslationKey, useTypedI18n } from "@renderer/i18n";
import type { AuthLossReason } from "@shared/auth";

import Loader from "@renderer/components/common/Loader.vue";
import { useRouter } from "vue-router";
import { connectionLogic } from "@renderer/logic/connection";
import { OnlineDocumentsDeclinedError } from "@renderer/logic/legal";
import { connectionStore } from "@renderer/store/connection.store";
import { brandingLogic } from "@renderer/logic/branding";

const { t } = useTypedI18n();

const router = useRouter();

// Worded here, since the error that reaches the renderer is only main's message.
const lossReasonKeys = {
    "steam-unavailable": "lobby.views.index.steamUnavailable",
    "steam-disabled": "lobby.views.index.steamDisabled",
    "steam-rejected": "lobby.views.index.steamRejected",
    "steam-banned": "lobby.views.index.steamBanned",
    "steam-not-owned": "lobby.views.index.steamNotOwned",
    "steam-api-unavailable": "lobby.views.index.steamApiUnavailable",
} as const satisfies Partial<Record<AuthLossReason, TranslationKey>>;

const connecting = ref(false);
const error = ref<string>();

async function enter() {
    const redirect = router.currentRoute.value.query.redirect as string | undefined;
    await router.replace(redirect || "/play");
}

// The session being restored can also arrive while this is on screen. A login from here moves on by itself, and
// this view is kept alive behind the others.
watch(
    () => connectionStore.isAuthenticated,
    (authenticated) => {
        if (authenticated && !connecting.value && router.currentRoute.value.path === "/") void enter();
    }
);

onActivated(async () => {
    // A previous session has usually been restored by now, so there is nothing to
    // log in to here.
    if (connectionStore.isAuthenticated) {
        await enter();

        return;
    }

    if (router.currentRoute.value.query.login === "true") {
        const query = { ...router.currentRoute.value.query };
        delete query.login;
        await router.replace({ path: "/", query });
        await login();
    }
});

async function login() {
    try {
        error.value = "";
        connecting.value = true;
        await connectionLogic.login();
        await connectionLogic.connect();
        const redirect = router.currentRoute.value.query.redirect as string | undefined;
        router.push(redirect || "/play");
    } catch (e) {
        if (e instanceof OnlineDocumentsDeclinedError) {
            error.value = t("lobby.views.index.documentsDeclined");
            return;
        }
        console.error(e);
        const reason = connectionStore.authLossReason;
        error.value = reason && reason in lossReasonKeys ? t(lossReasonKeys[reason as keyof typeof lossReasonKeys]) : (e as Error).message;
    } finally {
        // Removes the stutter when transitioning to the next page
        setTimeout(() => {
            connecting.value = false;
        }, 1000);
    }
}

async function abort() {
    connecting.value = false;
    error.value = "";
    await connectionLogic.logout();
    router.push("/");
}

// Deliberately leaves the stored credentials alone; being signed in without a
// connection is a valid state to sit in.
function playOffline() {
    router.push("/play");
}
</script>

<style lang="scss" scoped>
.container {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    height: 100%;
    width: 500px;
    margin-left: auto;
    margin-right: auto;
}

.logo {
    filter: drop-shadow(3px 3px 5px var(--shadow-4));
    margin-bottom: 80px;
}

.play-offline {
    display: flex;
    align-self: center;
    margin-top: var(--space-xl);
    font-size: var(--font-size-32);
    opacity: 0.3;
    &:hover {
        opacity: 1;
    }
}

.go-back-button {
    display: flex;
    align-self: center;
    margin-top: var(--space-4xl);
    font-size: var(--font-size-32);
    opacity: 0.3;
    &:hover {
        opacity: 1;
    }
}

.login-button {
    align-self: center;
    width: 500px;
    text-transform: uppercase;
    font-family: var(--font-display);
    font-weight: var(--font-weight-bold);
    font-size: var(--font-size-32);
    padding: var(--space-xl) var(--space-4xl);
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

.login-button:hover {
    box-shadow: 0 0 25px color-mix(in srgb, var(--accent-confirm) 60%, transparent);
}

.login-button::before {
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

.login-button:hover::before {
    box-shadow: 0 0 15px color-mix(in srgb, var(--accent-confirm) 40%, transparent);
}

.buttons-container {
    display: flex;
    gap: var(--space-xl);
    flex-direction: column;
    align-items: center;
}

.delayed-fade-enter-active {
    animation: fadeIn 0.5s ease-in-out;
    animation-delay: 2s;
    animation-fill-mode: both;
}

@keyframes fadeIn {
    from {
        opacity: 0;
    }
    to {
        opacity: 0.3;
    }
}
</style>
