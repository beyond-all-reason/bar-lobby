<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
What the Campaign tab opens in an edition without official content: what the premium version adds, and a link to where
it can be had. One box over most of the app's own background, which shows through it from the right: on the left the
logo, the words and the buttons, on the right pictures of the content. The logo and the background are the branding
pack's when there is one. The pictures are the files in assets/images/premium, in name order; while there are none, the
background pictures stand in. The address is `premiumUrl` in the client's config, and `allowedUrlLinks` there has to
allow it.
-->

<template>
    <div class="premium-screen">
        <section class="box">
            <div class="offer">
                <div class="words">
                    <img class="logo" :src="brandingLogic.logoFull()" alt="" />
                    <h1 class="title">{{ t("lobby.premium.title") }}</h1>
                    <LegalText :source="t('lobby.premium.description')" />
                    <LegalText :source="t('lobby.premium.features')" />
                </div>
                <div class="buttons">
                    <UiButton class="where-to-buy" type="action" @click="shellApi.openInBrowser(configStore.premiumUrl)">{{
                        t("lobby.premium.openLink")
                    }}</UiButton>
                    <button class="return" type="button" @click="leave">{{ t("lobby.premium.dismiss") }}</button>
                </div>
            </div>
            <div class="pictures">
                <ImageCarousel class="carousel" :images="images" />
            </div>
        </section>
    </div>
</template>

<script lang="ts" setup>
import { useRouter } from "vue-router";
import { shellApi } from "@renderer/api/shell";
import { premiumImages } from "@renderer/assets/assetFiles";
import ImageCarousel from "@renderer/components/premium/ImageCarousel.vue";
import LegalText from "@renderer/components/setup/LegalText.vue";
import UiButton from "@renderer/components/ui/UiButton.vue";
import { useScreenKeys } from "@renderer/composables/useScreenKeys";
import { useTypedI18n } from "@renderer/i18n";
import { brandingLogic } from "@renderer/logic/branding";
import { configStore } from "@renderer/store/config.store";

const { t } = useTypedI18n();
const router = useRouter();

const bundled = Object.values(premiumImages);
const images = bundled.length ? bundled : brandingLogic.backgroundPool();

const leave = () => router.push("/play/menu");
useScreenKeys({ Escape: () => void leave() });
</script>

<style lang="scss" scoped>
.premium-screen {
    position: fixed;
    inset: 0;
    display: block;
    padding: calc(var(--top-corners-reserve) + var(--space-lg)) var(--premium-margin) var(--premium-margin);
}

.box {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    grid-template-rows: minmax(0, 1fr);
    align-items: center;
    gap: var(--premium-pad);
    height: 100%;
    padding: var(--premium-pad);
    border: 1px solid var(--line-strong);
    background: var(--premium-fill);
    backdrop-filter: blur(var(--premium-blur));
    box-shadow: 0 0 var(--space-5xl) var(--shadow-4);
}

.offer {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: var(--premium-pad);
    height: 100%;
    min-height: 0;
    text-align: left;
}

// The words scroll in a window too small for them, so the buttons are always on screen.
.words {
    display: block;
    min-height: 0;
    overflow-y: auto;
    :deep(p),
    :deep(li) {
        font-size: var(--premium-text-size);
    }
}

.logo {
    display: block;
    max-width: 100%;
    height: var(--premium-logo-height);
    object-fit: contain;
    object-position: left;
}

.title {
    margin: var(--space-xl) 0;
    font-family: var(--font-display);
    font-size: var(--premium-title-size);
    font-weight: var(--font-weight-semibold);
    line-height: var(--line-height-tight);
}

.pictures {
    display: grid;
    place-items: center;
    height: 100%;
    container-type: size;
    // As wide as there is room for, unless that makes it taller than the box, as in a very wide window.
    .carousel {
        width: min(100cqw, 100cqh * 16 / 9);
    }
}

.buttons {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-xxl);
}

.where-to-buy {
    --button-large-pad-x: var(--premium-button-pad-x);
    --button-large-pad-y: var(--premium-button-pad-y);
    --button-large-label-size: var(--premium-button-size);
}

.return {
    padding: var(--space-md);
    border: 0;
    background: none;
    font-size: var(--font-size-16);
    color: var(--text-muted);
    cursor: pointer;
    &:hover {
        color: var(--text-primary);
    }
}
</style>
