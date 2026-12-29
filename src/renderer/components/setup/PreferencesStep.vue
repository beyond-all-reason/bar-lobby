<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="preferences">
        <div class="gridform">
            <div>
                <span>
                    <Icon :icon="language" />
                    {{ t("lobby.navbar.settings.language") }}
                </span>
            </div>
            <Select
                :modelValue="locale"
                @update:modelValue="(language: string) => settingsLogic.update({ language })"
                :options="localeOptions"
                optionLabel="label"
                optionValue="value"
            />
            <div>{{ t("lobby.navbar.settings.uiScale") }}</div>
            <div><UiScaleRange /></div>
        </div>

        <div class="section-header">{{ t("lobby.components.misc.firstLaunch.menuSound") }}</div>
        <div class="gridform">
            <div>{{ t("lobby.navbar.settings.musicVolume") }}</div>
            <Range
                :modelValue="settingsStore.musicVolume"
                @update:modelValue="(value: number | number[]) => settingsLogic.update({ musicVolume: value as number })"
                :min="0"
                :max="100"
                :step="1"
            />
            <div>{{ t("lobby.navbar.settings.sfxVolume") }}</div>
            <Range
                :modelValue="settingsStore.sfxVolume"
                @update:modelValue="(value: number | number[]) => settingsLogic.update({ sfxVolume: value as number })"
                :min="0"
                :max="100"
                :step="1"
            />
        </div>

        <div class="section-header">{{ t("lobby.components.misc.firstLaunch.gameSound") }}</div>
        <div class="gridform">
            <EngineSettingControl
                v-for="descriptor of gameVolumes"
                :key="descriptor.key"
                :descriptor="descriptor"
                :disabled="!engineSettingsStore.view?.status.usable"
            />
        </div>

        <Button class="green continue" @click="done">{{ t("lobby.components.misc.initialSetup.continue") }}</Button>
    </div>
</template>

<script lang="ts" setup>
import { onMounted } from "vue";
import { Icon } from "@iconify/vue";
import language from "@iconify-icons/mdi/language";
import Button from "@renderer/components/controls/Button.vue";
import Range from "@renderer/components/controls/Range.vue";
import Select from "@renderer/components/controls/Select.vue";
import EngineSettingControl from "@renderer/components/settings/EngineSettingControl.vue";
import UiScaleRange from "@renderer/components/settings/UiScaleRange.vue";
import { useLocaleOptions } from "@renderer/composables/useLocaleOptions";
import { useTypedI18n } from "@renderer/i18n";
import { engineSettingsLogic } from "@renderer/logic/engine-settings";
import { CURATED_ENGINE_SETTING_DESCRIPTORS } from "@renderer/logic/engine-settings/descriptors";
import { settingsLogic } from "@renderer/logic/settings";
import { engineSettingsStore } from "@renderer/store/engine-settings.store";
import { settingsStore } from "@renderer/store/settings.store";

const { t, locale } = useTypedI18n();
const { localeOptions } = useLocaleOptions();
const emit = defineEmits<{ (event: "done"): void }>();

// Only these two have defaults of the client's own. The other volumes' come from an engine, and there may be none yet.
const gameVolumes = CURATED_ENGINE_SETTING_DESCRIPTORS.filter(({ key }) => key === "snd_volmaster" || key === "snd_volmusic");

onMounted(() => engineSettingsLogic.load());

// Saved even when never picked, as a saved language is what says this page has been seen.
function done() {
    settingsLogic.update({ language: locale.value });
    emit("done");
}
</script>

<style lang="scss" scoped>
.preferences {
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
    width: min(640px, 80vw);
}

.section-header {
    margin-top: var(--space-md);
    font-size: var(--font-size-11);
    text-transform: uppercase;
    letter-spacing: var(--letter-spacing-wide);
    opacity: 0.5;
    border-bottom: 1px solid var(--line-strong);
    padding-bottom: var(--space-sm);
}

.gridform {
    grid-template-columns: 200px minmax(300px, 1fr);
}

.continue {
    align-self: center;
    margin-top: var(--space-md);
}
</style>
