<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The bottom bar: the main menu on the left and Exit on the right, with the open section's tabs standing on top of it.
Structure only; every value is a token.
-->

<template>
    <footer class="bottom-bar">
        <!-- A page of no section has no tabs. The strip fades in and out, its fill with its labels. -->
        <Transition name="tabs-fade">
            <SubMenu v-if="tabs.length" class="tabs" :items="tabs" :current="currentTab" @select="goTab" />
        </Transition>
        <div class="bar">
            <nav class="menu">
                <MainMenuButton
                    v-for="section in sections"
                    :key="section.id"
                    :selected="section.id === currentSection?.id"
                    :disabled="!section.to && section.id !== 'continue'"
                    @click="choose(section)"
                >
                    {{ section.label }}
                </MainMenuButton>
            </nav>
            <MainMenuButton @click="exitOpen = true">{{ t("lobby.navbar.tooltips.exit") }}</MainMenuButton>
        </div>
    </footer>
</template>

<script lang="ts" setup>
import { computed, inject, Ref } from "vue";
import { useRouter } from "vue-router";
import MainMenuButton from "@renderer/components/chrome/MainMenuButton.vue";
import SubMenu from "@renderer/components/chrome/SubMenu.vue";
import { MAIN_MENU, MenuSection, MenuTab } from "@renderer/components/chrome/menu";
import { campaignFlowLogic, campaignUnderWay } from "@renderer/logic/campaign-flow";
import { settingsStore } from "@renderer/store/settings.store";
import { battleStore } from "@renderer/store/battle.store";
import { useTypedI18n } from "@renderer/i18n";

const { t } = useTypedI18n();
const router = useRouter();
const exitOpen = inject<Ref<boolean>>("exitOpen")!;
const routes = router.getRoutes();

// A tab is offered when its route exists and the player may see it.
function available(tab: MenuTab): boolean {
    if (tab.to === "game-mode-selector") return true;
    const route = routes.find((r) => r.path === tab.to);
    return !!route && (!route.meta.devOnly || settingsStore.devMode);
}

const path = computed(() => router.currentRoute.value.path);
const under = (prefix: string) => path.value === prefix || path.value.startsWith(`${prefix}/`);

// Continue appears only for a player with a campaign under way, and opens it on its next mission.
const sections = computed(() => MAIN_MENU.filter((section) => section.id !== "continue" || !!campaignUnderWay.value));
const currentSection = computed(() => MAIN_MENU.find((section) => section.owns.some(under)));
const tabs = computed(() => (currentSection.value?.tabs ?? []).filter(available).map((tab) => ({ id: tab.id, label: tab.label })));
const currentTab = computed(() => {
    const tab = currentSection.value?.tabs.find((tab) => [tab.to, ...(tab.also ?? [])].some(under));
    return tab?.id;
});

function go(to: string) {
    router.push(to);
}

function choose(section: MenuSection) {
    if (section.id === "continue" && campaignUnderWay.value) {
        campaignFlowLogic.open(campaignUnderWay.value);
        go("/play/campaign");
    } else if (section.to) {
        go(section.to);
    }
}

function goTab(id: string) {
    const tab = currentSection.value?.tabs.find((tab) => tab.id === id);
    if (!tab) return;
    if (tab.to === "game-mode-selector") battleStore.isSelectingGameMode = true;
    else go(tab.to);
}
</script>

<style lang="scss" scoped>
.bottom-bar {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    transition: opacity var(--bars-fade);
    // Put away, the bar fades as one with its fill and its tabs, and is out of reach once it has gone.
    &.hidden {
        opacity: 0;
        visibility: hidden;
        transition:
            opacity var(--bars-fade),
            visibility 0s var(--bars-fade);
    }
}

.tabs {
    margin-left: var(--bottom-bar-tabs-left);
}

.tabs-fade-enter-active,
.tabs-fade-leave-active {
    transition: opacity var(--bars-fade);
}
.tabs-fade-enter-from,
.tabs-fade-leave-to {
    opacity: 0;
}

.bar {
    display: flex;
    align-items: stretch;
    justify-content: space-between;
    align-self: stretch;
    height: var(--bottom-bar-height);
    padding: 0 var(--bottom-bar-pad-x);
    border-top: var(--bottom-bar-rule-width) solid var(--bottom-bar-rule);
    background: var(--bottom-bar-fill);
}

.menu {
    display: flex;
    gap: var(--bottom-bar-gap);
}
</style>
