<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<route lang="json5">
{ meta: { empty: true, blurBg: true, transition: { name: "fade" } } }
</route>

<template>
    <div class="container">
        <img ref="logo" class="logo" :src="brandingLogic.logoFull()" />
        <Transition mode="out-in" name="fade">
            <div v-if="connecting" class="connecting-container">
                <div class="relative">
                    <Loader></Loader>
                </div>
                <div v-if="browserLaunch" class="browser-fallback">
                    <template v-if="showManualLink">
                        <p class="browser-fallback__message" :class="{ 'txt-error': browserLaunch.browserOpenFailed }">
                            {{
                                browserLaunch.browserOpenFailed
                                    ? t("lobby.views.index.browserOpenFailed")
                                    : t("lobby.views.index.openLinkManually")
                            }}
                        </p>
                        <div class="browser-fallback__url-row">
                            <input type="text" class="browser-fallback__input" readonly :value="browserLaunch.url" @focus="selectUrl" />
                            <button type="button" class="browser-fallback__copy" @click="copyLink">
                                {{ copied ? t("lobby.views.index.linkCopied") : t("lobby.views.index.copyLink") }}
                            </button>
                        </div>
                    </template>
                    <Transition v-else :appear="true" name="delayed-fade">
                        <button type="button" class="browser-fallback__toggle" @click="showManualLink = true">
                            {{ t("lobby.views.index.browserDidNotOpen") }}
                        </button>
                    </Transition>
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
import { onActivated, onUnmounted, ref } from "vue";
import { useTypedI18n } from "@renderer/i18n";

import type { AuthBrowserLaunch } from "@main/services/auth.service";
import Loader from "@renderer/components/common/Loader.vue";
import { useRouter } from "vue-router";
import { authApi } from "@renderer/api/auth";
import { connectionLogic } from "@renderer/logic/connection";
import { connectionStore } from "@renderer/store/connection.store";
import { brandingLogic } from "@renderer/logic/branding";

const { t } = useTypedI18n();

const router = useRouter();

const connecting = ref(false);
const error = ref<string>();
const browserLaunch = ref<AuthBrowserLaunch | null>(null);
const showManualLink = ref(false);
const copied = ref(false);

let copiedTimer: ReturnType<typeof setTimeout> | undefined;

function clearCopiedState() {
    copied.value = false;
    if (copiedTimer) {
        clearTimeout(copiedTimer);
        copiedTimer = undefined;
    }
}

function resetBrowserLaunch() {
    browserLaunch.value = null;
    showManualLink.value = false;
    clearCopiedState();
}

const unsubscribeBrowserLaunch = authApi.onBrowserLaunch((launch) => {
    browserLaunch.value = launch;
    clearCopiedState();
    showManualLink.value = Boolean(launch?.browserOpenFailed);
});

onUnmounted(() => {
    unsubscribeBrowserLaunch();
    clearCopiedState();
});

onActivated(async () => {
    // The store restores a previous session before the UI mounts, so there is
    // nothing to log in to here.
    if (connectionStore.isAuthenticated) {
        const redirect = router.currentRoute.value.query.redirect as string | undefined;
        await router.replace(redirect || "/play");

        return;
    }

    if (router.currentRoute.value.query.login === "true") {
        const query = { ...router.currentRoute.value.query };
        delete query.login;
        await router.replace({ path: "/", query });
        await login();
    }
});

function selectUrl(event: FocusEvent) {
    (event.target as HTMLInputElement | null)?.select();
}

async function copyLink() {
    if (!browserLaunch.value) return;
    try {
        await navigator.clipboard.writeText(browserLaunch.value.url);
        clearCopiedState();
        copied.value = true;
        copiedTimer = setTimeout(() => {
            copied.value = false;
            copiedTimer = undefined;
        }, 2000);
    } catch (e) {
        console.error("Failed to copy authorization URL:", e);
    }
}

async function login() {
    try {
        error.value = "";
        resetBrowserLaunch();
        connecting.value = true;
        await connectionLogic.login();
        await connectionLogic.connect();
        const redirect = router.currentRoute.value.query.redirect as string | undefined;
        router.push(redirect || "/play");
    } catch (e) {
        console.error(e);
        error.value = (e as Error).message;
    } finally {
        resetBrowserLaunch();
        // Removes the stutter when transitioning to the next page
        setTimeout(() => {
            connecting.value = false;
        }, 1000);
    }
}

async function abort() {
    connecting.value = false;
    error.value = "";
    resetBrowserLaunch();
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
    filter: drop-shadow(3px 3px 5px rgba(0, 0, 0, 0.8));
    margin-bottom: 80px;
}

.connecting-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
}

.browser-fallback {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    margin-top: 36px;
    width: 100%;

    &__message {
        margin: 0;
        font-size: 14px;
        text-align: center;
        color: rgba(255, 255, 255, 0.75);
    }

    &__url-row {
        display: flex;
        align-items: stretch;
        gap: 8px;
        width: 100%;
    }

    &__input {
        flex: 1;
        min-width: 0;
        padding: 8px 10px;
        font-size: 13px;
        color: rgba(255, 255, 255, 0.9);
        background: rgba(0, 0, 0, 0.45);
        border: 1px solid rgba(255, 255, 255, 0.2);
        border-radius: 2px;
    }

    &__copy {
        padding: 8px 14px;
        font-size: 13px;
        font-weight: 600;
        white-space: nowrap;
        color: #fff;
        background: rgba(255, 255, 255, 0.14);
        border: 1px solid rgba(255, 255, 255, 0.25);
        border-radius: 2px;
        cursor: pointer;

        &:hover {
            background: rgba(255, 255, 255, 0.24);
        }
    }

    &__toggle {
        font-size: 14px;
        color: rgba(255, 255, 255, 0.8);
        opacity: 0.5;
        text-decoration: underline;
        cursor: pointer;

        &:hover {
            opacity: 1;
        }
    }
}

.play-offline {
    display: flex;
    align-self: center;
    margin-top: 20px;
    font-size: 32px;
    opacity: 0.3;
    &:hover {
        opacity: 1;
    }
}

.go-back-button {
    display: flex;
    align-self: center;
    margin-top: 42px;
    font-size: 32px;
    opacity: 0.3;
    &:hover {
        opacity: 1;
    }
}

.login-button {
    align-self: center;
    width: 500px;
    text-transform: uppercase;
    font-family: Rajdhani;
    font-weight: bold;
    font-size: 2rem;
    padding: 20px 40px;
    color: #fff;
    background: linear-gradient(90deg, #22c55e, #16a34a);
    border: none;
    border-radius: 2px;
    box-shadow: 0 0 15px rgba(34, 197, 94, 0.4);
    text-align: center;
    cursor: pointer;
    position: relative;
    overflow: hidden;
    transition:
        transform 0.3s ease,
        box-shadow 0.3s ease;
}

.login-button:hover {
    box-shadow: 0 0 25px rgba(34, 197, 94, 0.6);
}

.login-button::before {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 200%;
    height: 200%;
    background: rgba(255, 255, 255, 0.2);
    transform: translate(-50%, -50%) scale(0);
    border-radius: 50%;
    transition: transform 0.4s ease;
}

.login-button:hover::before {
    box-shadow: 0 8px 15px rgba(34, 197, 94, 0.4);
}

.buttons-container {
    display: flex;
    gap: 20px;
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
