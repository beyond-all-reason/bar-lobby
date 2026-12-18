<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <Modal
        :modelValue="modelValue"
        :title="t('lobby.navbar.settings.title')"
        no-padding
        @update:modelValue="(open: boolean) => emit('update:modelValue', open)"
    >
        <TabView class="settings-tabs">
            <TabPanel :header="t('lobby.navbar.settings.tabClient')">
                <div class="gridform">
                    <div class="section-header">{{ t("lobby.navbar.settings.sectionDisplay") }}</div>

                    <div>{{ t("lobby.navbar.settings.resolution") }}</div>
                    <Select v-model="displayMode" :options="resolutionOptions" optionLabel="label" optionValue="value" />

                    <div>{{ t("lobby.navbar.settings.display") }}</div>
                    <Select v-model="selectedDisplay" :options="displayOptions" optionLabel="label" optionValue="value" />

                    <div>{{ t("lobby.navbar.settings.uiScale") }}</div>
                    <!-- Wrapped so the cell, not the slider, takes gridform's positional rule for
            the label column. See #716. -->
                    <div>
                        <Range
                            :modelValue="shownScalePercent"
                            commitOnRelease
                            :min="UI_SCALE_MIN * 100"
                            :max="UI_SCALE_MAX * 100"
                            :step="UI_SCALE_STEP * 100"
                            @preview="(value: number | number[]) => (draggedScalePercent = value as number)"
                            @update:modelValue="commitScalePercent"
                        />
                    </div>

                    <div class="section-header">{{ t("lobby.navbar.settings.sectionSound") }}</div>

                    <div>{{ t("lobby.navbar.settings.sfxVolume") }}</div>
                    <Range
                        :modelValue="settingsStore.sfxVolume"
                        @update:modelValue="(value: number | number[]) => settingsLogic.update({ sfxVolume: value as number })"
                        :min="0"
                        :max="100"
                        :step="1"
                    />

                    <div>{{ t("lobby.navbar.settings.musicVolume") }}</div>
                    <Range
                        :modelValue="settingsStore.musicVolume"
                        @update:modelValue="(value: number | number[]) => settingsLogic.update({ musicVolume: value as number })"
                        :min="0"
                        :max="100"
                        :step="1"
                    />

                    <div class="section-header">{{ t("lobby.navbar.settings.sectionGeneral") }}</div>

                    <div>
                        <span>
                            <Icon :icon="language" />
                            {{ t("lobby.navbar.settings.language") }}
                        </span>
                    </div>
                    <Select
                        :modelValue="settingsStore.language"
                        @update:modelValue="(language: string) => settingsLogic.update({ language })"
                        :options="localeOptions"
                        optionLabel="label"
                        optionValue="value"
                    />

                    <div>{{ t("lobby.navbar.settings.skipIntro") }}</div>
                    <Checkbox
                        :modelValue="settingsStore.skipIntro"
                        @update:modelValue="(skipIntro) => settingsLogic.update({ skipIntro })"
                    />

                    <template v-if="settingsStore.devMode">
                        <div>{{ t("lobby.navbar.settings.loginAutomatically") }}</div>
                        <Checkbox
                            :modelValue="settingsStore.loginAutomatically"
                            @update:modelValue="(loginAutomatically) => settingsLogic.update({ loginAutomatically })"
                        />
                    </template>

                    <div>{{ t("lobby.navbar.settings.devMode") }}</div>
                    <Checkbox :modelValue="settingsStore.devMode" @update:modelValue="(devMode) => settingsLogic.update({ devMode })" />

                    <OverlayPanel ref="op">
                        <div class="container">
                            {{ tooltipMessage }}
                        </div>
                    </OverlayPanel>
                    <Button :disabled="isUploadingLogs" @click="uploadLogsCommand">{{ t("lobby.navbar.settings.uploadLogs") }}</Button>

                    <div class="section-header">{{ t("lobby.navbar.settings.storage") }}</div>

                    <div>{{ t("lobby.navbar.settings.assetsPath") }}</div>
                    <div class="flex-col gap-sm">
                        <div class="path-row">
                            <Textbox :model-value="currentAssetsPath" readonly class="path-input" />
                            <Button
                                v-if="infosStore.features.changeAssetsPath"
                                class="slim"
                                :disabled="isBusy"
                                @click="browseForNewAssetsPath"
                                >{{ t("lobby.navbar.settings.browse") }}</Button
                            >
                        </div>
                        <small v-if="assetsPathError" class="path-error">{{ assetsPathError }}</small>
                    </div>

                    <template v-if="pendingAssetsPath && pendingAssetsPath !== currentAssetsPath">
                        <div></div>
                        <div class="pending-section">
                            <Textbox :model-value="pendingAssetsPath" readonly class="path-input" />
                            <div v-if="isTransferring" class="copy-progress">
                                <div class="progress-bar">
                                    <div class="progress-fill" :style="{ width: copyProgressPercent + '%' }"></div>
                                </div>
                                <small>{{ t("lobby.navbar.settings.transferringFiles", { percent: copyProgressPercent }) }}</small>
                            </div>
                            <div v-else class="change-mode-section">
                                <label class="radio-option" :class="{ selected: changeMode === 'move' }">
                                    <input v-model="changeMode" type="radio" value="move" name="changeMode" />
                                    <div>
                                        <span>{{ t("lobby.navbar.settings.moveToNewLocation") }}</span>
                                        <small>{{ t("lobby.navbar.settings.moveToNewLocationDesc") }}</small>
                                    </div>
                                </label>
                                <label class="radio-option" :class="{ selected: changeMode === 'copy' }">
                                    <input v-model="changeMode" type="radio" value="copy" name="changeMode" />
                                    <div>
                                        <span>{{ t("lobby.navbar.settings.copyToNewLocation") }}</span>
                                        <small>{{ t("lobby.navbar.settings.copyToNewLocationDesc") }}</small>
                                    </div>
                                </label>
                                <label class="radio-option" :class="{ selected: changeMode === 'change-only' }">
                                    <input v-model="changeMode" type="radio" value="change-only" name="changeMode" />
                                    <div>
                                        <span>{{ t("lobby.navbar.settings.useNewLocationOnly") }}</span>
                                        <small>{{ t("lobby.navbar.settings.useNewLocationOnlyDesc") }}</small>
                                    </div>
                                </label>
                                <small v-if="pathError" class="path-error">{{ pathError }}</small>
                                <Button class="green slim" :disabled="isBusy" @click="applyPathChange">{{
                                    t("lobby.navbar.settings.apply")
                                }}</Button>
                            </div>
                        </div>
                    </template>

                    <div>{{ t("lobby.navbar.settings.singleplayerSaves") }}</div>
                    <div class="flex-col gap-sm">
                        <Button class="red slim" @click="confirmDeleteSaves = true">{{
                            t("lobby.navbar.settings.deleteSingleplayerSaves")
                        }}</Button>
                        <small v-if="savesDeleted">{{ t("lobby.navbar.settings.singleplayerSavesDeleted") }}</small>
                        <small v-else-if="deleteSavesError" class="path-error">{{ t(deleteSavesError) }}</small>
                    </div>

                    <template v-if="settingsStore.devMode && linkStatus.supported">
                        <div class="section-header">{{ t("lobby.navbar.settings.sectionAccount") }}</div>

                        <div>{{ t("lobby.navbar.settings.linkAccountLabel") }}</div>
                        <small v-if="linkStatus.linked">{{ t("lobby.navbar.settings.accountLinked") }}</small>
                        <Button v-else class="slim" @click="linkAccount">{{ t("lobby.navbar.settings.linkAccount") }}</Button>
                    </template>

                    <div>{{ t("lobby.navbar.settings.resetSettingsLabel") }}</div>
                    <div class="flex-col gap-sm">
                        <Button class="red slim" @click="confirmResetSettings = true">{{
                            t("lobby.navbar.settings.resetSettings")
                        }}</Button>
                        <small v-if="settingsReset">{{ t("lobby.navbar.settings.resetSettingsDone") }}</small>
                        <small v-else-if="resetSettingsError" class="path-error">{{ t(resetSettingsError) }}</small>
                    </div>
                </div>
            </TabPanel>
            <TabPanel :header="t('lobby.navbar.settings.tabGame')">
                <EngineSettingsSection />
            </TabPanel>
        </TabView>
    </Modal>

    <Modal v-model="confirmDeleteSaves" :title="t('lobby.navbar.settings.deleteSingleplayerSavesTitle')">
        <div class="confirm flex-col gap-md">
            <div>{{ t("lobby.navbar.settings.deleteSingleplayerSavesBody") }}</div>
            <div class="flex-row gap-md">
                <Button class="fullwidth" @click="confirmDeleteSaves = false">{{ t("lobby.navbar.settings.cancel") }}</Button>
                <Button class="fullwidth red" @click="deleteSaves">{{ t("lobby.navbar.settings.deleteSingleplayerSavesConfirm") }}</Button>
            </div>
        </div>
    </Modal>

    <Modal v-model="confirmResetSettings" :title="t('lobby.navbar.settings.resetSettingsTitle')">
        <div class="confirm flex-col gap-md">
            <div>{{ t("lobby.navbar.settings.resetSettingsBody") }}</div>
            <div class="flex-row gap-md">
                <Button class="fullwidth" @click="confirmResetSettings = false">{{ t("lobby.navbar.settings.cancel") }}</Button>
                <Button class="fullwidth red" @click="resetSettings">{{ t("lobby.navbar.settings.resetSettingsConfirm") }}</Button>
            </div>
        </div>
    </Modal>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import Modal from "@renderer/components/common/Modal.vue";
import Checkbox from "@renderer/components/controls/Checkbox.vue";
import Range from "@renderer/components/controls/Range.vue";
import Select from "@renderer/components/controls/Select.vue";
import Button from "@renderer/components/controls/Button.vue";
import Textbox from "@renderer/components/controls/Textbox.vue";
import OverlayPanel from "primevue/overlaypanel";
import TabPanel from "primevue/tabpanel";
import TabView from "@renderer/components/common/TabView.vue";
import EngineSettingsSection from "@renderer/components/settings/EngineSettingsSection.vue";
import { IpcCallError } from "@renderer/api/ipc-call";
import { mainWindowApi } from "@renderer/api/main-window";
import { pathsApi } from "@renderer/api/paths";
import { diskSpaceLogic } from "@renderer/logic/disk-space";
import { insufficientSpaceOf } from "@shared/disk-space";
import { settingsLogic } from "@renderer/logic/settings";
import { accountLinkLogic } from "@renderer/logic/account-link";
import type { LinkStatus } from "@shared/auth";
import { settingsStore } from "@renderer/store/settings.store";
import {
    MIN_WINDOW_SIZE,
    SUPPORTED_ASPECT_RATIOS,
    UI_SCALE_MAX,
    UI_SCALE_MIN,
    UI_SCALE_STEP,
    WINDOW_HEIGHT_STEPS,
} from "@main/config/window";
import { contentsStore } from "@renderer/store/contents.store";
import { infosStore } from "@renderer/store/infos.store";
import { singleplayerLogic } from "@renderer/logic/singleplayer";
import { isUnsettled } from "@main/content/content-state";
import { refreshEnginesStore } from "@renderer/store/engine.store";
import { refreshGameStore } from "@renderer/store/game.store";
import { refreshMapsStore } from "@renderer/store/maps.store";
import { isUploadingLogs, uploadLogs } from "@renderer/utils/log";
import { type TranslationKey, useTypedI18n } from "@renderer/i18n";
import language from "@iconify-icons/mdi/language";
import { Icon } from "@iconify/vue";
import { useLocaleOptions } from "@renderer/composables/useLocaleOptions";
const { t } = useTypedI18n();
const { localeOptions } = useLocaleOptions();

const currentAssetsPath = ref("");
const pendingAssetsPath = ref<string | null>(null);
const changeMode = ref<"move" | "copy" | "change-only">("move");
const isTransferring = ref(false);
const isChanging = ref(false);
const copyProgress = ref({ copied: 0, total: 0 });
const copyProgressPercent = computed(() => {
    if (copyProgress.value.total === 0) return 0;
    return Math.round((copyProgress.value.copied / copyProgress.value.total) * 100);
});
const pathError = ref("");
const assetsPathError = ref("");
const hasActiveDownloads = computed(() => contentsStore.inFlight.some(isUnsettled));
const isBusy = computed(() => isTransferring.value || isChanging.value || hasActiveDownloads.value);

let cleanupCopyProgress: (() => void) | undefined;

// Declared rather than left to fall through: the confirmation modal makes this a second
// root, and Vue only inherits attributes onto a single one.
const props = defineProps<{ modelValue?: boolean }>();
const emit = defineEmits<{ (event: "update:modelValue", open: boolean): void }>();

watch(
    () => props.modelValue,
    async (isOpen) => {
        if (isOpen) {
            loadDisplays();
            await loadCurrentAssetsPath();
        }
    }
);

onMounted(async () => {
    loadDisplays();
    await loadCurrentAssetsPath();
    cleanupCopyProgress = pathsApi.onCopyProgress((progress) => {
        copyProgress.value = progress;
    });
});

onUnmounted(() => {
    cleanupCopyProgress?.();
});

function errorMessage(err: unknown) {
    const shortfall = insufficientSpaceOf(err);
    if (shortfall) {
        return diskSpaceLogic.describe(shortfall);
    }
    const cause = err instanceof IpcCallError ? err.cause : err;
    return cause instanceof Error ? cause.message : String(cause);
}

async function loadCurrentAssetsPath() {
    try {
        currentAssetsPath.value = await pathsApi.getCurrentAssetsPath();
        assetsPathError.value = "";
    } catch (err) {
        assetsPathError.value = errorMessage(err);
    }
}

async function browseForNewAssetsPath() {
    assetsPathError.value = "";
    try {
        const chosen = await pathsApi.selectFolder();
        if (chosen) {
            pendingAssetsPath.value = chosen;
        }
    } catch (err) {
        assetsPathError.value = errorMessage(err);
    }
}

async function applyPathChange() {
    if (!pendingAssetsPath.value) return;
    pathError.value = "";
    contentsStore.isPathChanging = true;
    try {
        try {
            if (changeMode.value === "change-only") {
                isChanging.value = true;
                await pathsApi.changePath(pendingAssetsPath.value);
            } else {
                isTransferring.value = true;
                copyProgress.value = { copied: 0, total: 0 };
                if (changeMode.value === "move") {
                    await pathsApi.moveAndChangePath(pendingAssetsPath.value);
                } else {
                    await pathsApi.copyAndChangePath(pendingAssetsPath.value);
                }
            }
        } catch (err) {
            pathError.value = errorMessage(err);
            return;
        }
        pendingAssetsPath.value = null;
        // The change has already happened, so a failed refresh must not be reported as a failed change.
        try {
            await Promise.all([refreshEnginesStore(), refreshGameStore(), refreshMapsStore()]);
        } catch (err) {
            console.error("Failed to refresh content after changing the assets path:", err);
        }
        await loadCurrentAssetsPath();
    } finally {
        isTransferring.value = false;
        isChanging.value = false;
        contentsStore.isPathChanging = false;
    }
}

const confirmDeleteSaves = ref(false);
const savesDeleted = ref(false);
const deleteSavesError = ref<TranslationKey>();

async function deleteSaves() {
    confirmDeleteSaves.value = false;
    deleteSavesError.value = await singleplayerLogic.deleteAllSaves();
    savesDeleted.value = deleteSavesError.value === undefined;
}

// Asked each time the menu opens, since it depends on the session and the server in use.
const linkStatus = ref<LinkStatus>({ supported: false, linked: false });

watch(
    () => props.modelValue,
    async (isOpen) => {
        if (isOpen) linkStatus.value = await accountLinkLogic.getStatus();
    },
    { immediate: true }
);

function linkAccount() {
    emit("update:modelValue", false);
    void accountLinkLogic.start();
}

const confirmResetSettings = ref(false);
const settingsReset = ref(false);
const resetSettingsError = ref<TranslationKey>();

async function resetSettings() {
    confirmResetSettings.value = false;
    resetSettingsError.value = await settingsLogic.reset();
    settingsReset.value = resetSettingsError.value === undefined;
}

// Reopening the menu shouldn't still say how the last delete or reset went.
watch(
    () => props.modelValue,
    () => {
        savesDeleted.value = false;
        deleteSavesError.value = undefined;
        settingsReset.value = false;
        resetSettingsError.value = undefined;
    }
);

const op = ref();
const tooltipMessage = ref("");

const displays = ref<Awaited<ReturnType<typeof mainWindowApi.getDisplays>>>([]);

// Fetched again rather than kept, since monitors come and go and the window moves between them.
async function loadDisplays() {
    displays.value = await mainWindowApi.getDisplays();
}

// Reported once the window settles after any move or resize, keyboard and Linux moves included.
const stopFollowingWindowState = mainWindowApi.onWindowStateChanged(() => loadDisplays());
onUnmounted(stopFollowingWindowState);

// Where the window is, which the sizes are for. It can differ from the saved display, since a keyboard move or any move on Linux isn't saved.
const targetDisplay = computed(() => displays.value.find((d) => d.current) ?? displays.value.find((d) => d.primary) ?? displays.value[0]);

const sizeKey = (width: number, height: number) => `${width}x${height}`;

// Only the monitor's own shape is offered. Snapped to the nearest supported ratio so the
// labels stay meaningful on unusual displays.
const displayRatio = computed(() => {
    const display = targetDisplay.value;
    if (!display) return SUPPORTED_ASPECT_RATIOS[0];

    const actual = display.size.width / display.size.height;

    return SUPPORTED_ASPECT_RATIOS.reduce((closest, candidate) =>
        Math.abs(candidate.ratio - actual) < Math.abs(closest.ratio - actual) ? candidate : closest
    );
});

const resolutionOptions = computed(() => {
    const fullscreen = { label: t("lobby.navbar.settings.fullscreenOption"), value: "fullscreen" as const };
    const maximized = { label: t("lobby.navbar.settings.maximizedOption"), value: "maximized" as const };
    const display = targetDisplay.value;
    if (!display) return [fullscreen, maximized];

    // Dev mode offers every shape, so the UI can be checked at a known size such as 1920 x 1080 on any monitor.
    const ratios = settingsStore.devMode
        ? [displayRatio.value, ...SUPPORTED_ASPECT_RATIOS.filter((candidate) => candidate !== displayRatio.value)]
        : [displayRatio.value];
    const windowed = ratios.flatMap(({ label: ratioLabel, ratio }) =>
        WINDOW_HEIGHT_STEPS.map((height) => ({ width: Math.round((height * ratio) / 2) * 2, height }))
            .filter(
                ({ width, height }) =>
                    width >= MIN_WINDOW_SIZE.width &&
                    height >= MIN_WINDOW_SIZE.height &&
                    width <= display.workArea.width &&
                    height <= display.workArea.height
            )
            .map(({ width, height }) => ({ label: `${width} x ${height} (${ratioLabel})`, value: sizeKey(width, height) }))
    );

    // The window can be dragged to any size, so its current one may be none of these.
    const stored = sizeKey(settingsStore.windowWidth, settingsStore.windowHeight);
    if (!settingsStore.fullscreen && !settingsStore.maximized && !windowed.some((option) => option.value === stored)) {
        windowed.unshift({ label: `${settingsStore.windowWidth} x ${settingsStore.windowHeight}`, value: stored });
    }

    return [fullscreen, maximized, ...windowed];
});

const displayMode = computed<string>({
    get: () => {
        if (settingsStore.fullscreen) return "fullscreen";
        if (settingsStore.maximized) return "maximized";

        return sizeKey(settingsStore.windowWidth, settingsStore.windowHeight);
    },
    set: (value) => {
        const fullscreen = value === "fullscreen";
        const maximized = value === "maximized";
        if (fullscreen || maximized) {
            settingsLogic.update({ fullscreen, maximized });

            return;
        }

        const [windowWidth, windowHeight] = value.split("x").map(Number);
        settingsLogic.update({ fullscreen, maximized, windowWidth, windowHeight });
    },
});

const selectedDisplay = computed<number | undefined>({
    // The one the lobby reopens on, falling back to where it is when none is saved or it is unplugged.
    get: () => (displays.value.some((d) => d.id === settingsStore.displayId) ? settingsStore.displayId : targetDisplay.value?.id),
    set: async (displayId) => {
        if (displayId === undefined) return;

        await settingsLogic.setDisplay(displayId);
        await loadDisplays();
    },
});

const scaleRange = ref({ min: 1, max: 1, os: 1 });

// The achievable range moves with the window, so the control has to follow it.
const stopFollowingScaleRange = mainWindowApi.onScaleRangeChanged((range) => (scaleRange.value = range));
onUnmounted(stopFollowingScaleRange);

onMounted(async () => {
    scaleRange.value = await mainWindowApi.getScaleRange();
});

// Null means the user has never set one, and the OS scale is what to start them at.
const uiScalePercent = computed(() => Math.round((settingsStore.uiScale ?? scaleRange.value.os) * 100));

const draggedScalePercent = ref<number | null>(null);
const shownScalePercent = computed(() => draggedScalePercent.value ?? uiScalePercent.value);

function commitScalePercent(value: number | number[]) {
    const percent = Math.round(value as number);

    draggedScalePercent.value = null;
    // Against what the slider showed, not the stored value, which is null until first set.
    if (percent === uiScalePercent.value) return;

    settingsLogic.update({ uiScale: percent / 100 });
}

// Same source as the move and the size list, so a detached monitor cannot be offered.
// The monitor's own resolution rather than the OS-scaled one, since that is what players know it by.
// The number stays, as two of the same model share a name, and some platforms give none.
const displayOptions = computed(() =>
    displays.value.map(({ index, id, label, primary, scaleFactor, size }) => {
        const resolution = `${Math.round(size.width * scaleFactor)} x ${Math.round(size.height * scaleFactor)}`;
        const details = primary ? t("lobby.navbar.settings.displayDetailsPrimary", { size: resolution }) : resolution;
        const name = label.trim();

        return {
            label: name
                ? t("lobby.navbar.settings.labelDisplayNamed", { id: index + 1, name, details })
                : t("lobby.navbar.settings.labelDisplay", { id: index + 1, details }),
            value: id,
        };
    })
);

async function uploadLogsCommand(event) {
    // Store off event and target to avoid async issue
    const curE = event;
    const curTarget = curE.currentTarget;

    // Do the operations
    try {
        const url = await uploadLogs();
        await navigator.clipboard.writeText(url);
        tooltipMessage.value = t("lobby.navbar.settings.logUrlCopied");
    } catch (e) {
        if (typeof e === "string") {
            tooltipMessage.value = e;
        } else {
            tooltipMessage.value = t("lobby.navbar.settings.couldNotUploadLog");
        }
    }

    // Display feedback
    op.value.show(curE, curTarget);
}
</script>

<style lang="scss" scoped>
// Capped so a long tab, such as every engine variable, scrolls within the window instead of running off it.
.settings-tabs {
    display: flex;
    flex-direction: column;
    max-height: 80vh;
    :deep(.p-tabview-panels) {
        min-height: 0;
    }
}

.confirm {
    width: 352px;
}

.container {
    background-color: var(--scrim-2);
    backdrop-filter: blur(5px);
}

.section-header {
    grid-column: 1 / -1;
    margin-top: var(--space-md);
    font-size: var(--font-size-11);
    text-transform: uppercase;
    letter-spacing: var(--letter-spacing-wide);
    opacity: 0.5;
    border-bottom: 1px solid var(--line-strong);
    padding-bottom: var(--space-sm);
}

.path-row {
    display: flex;
    align-items: center;
    gap: var(--space-sm);

    .path-input {
        flex: 1;
        min-width: 0;
    }
}

.pending-section {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);

    .path-input {
        width: 100%;
    }
}

.change-mode-section {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
}

.path-error {
    color: var(--accent-danger-text);
    font-size: var(--font-size-11);
}

.radio-option {
    display: flex;
    align-items: flex-start;
    gap: var(--space-md);
    padding: var(--space-sm) var(--space-md);
    border-radius: var(--radius-sm);
    border: 1px solid var(--line-subtle);
    cursor: pointer;
    transition: border-color 0.15s;

    &:hover {
        border-color: var(--line-emphasis);
    }

    &.selected {
        border-color: color-mix(in srgb, var(--accent-confirm) 60%, transparent);
    }

    input[type="radio"] {
        margin-top: var(--space-xs);
        accent-color: color-mix(in srgb, var(--accent-confirm) 80%, transparent);
    }

    div {
        display: flex;
        flex-direction: column;
        gap: var(--space-xxs);
    }

    span {
        font-size: var(--font-size-12);
    }

    small {
        opacity: 0.5;
        font-size: var(--font-size-11);
    }
}

.copy-progress {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);

    small {
        opacity: 0.7;
        font-size: var(--font-size-11);
    }
}

.progress-bar {
    height: 6px;
    background: var(--surface-3);
    border-radius: var(--radius-sm);
    overflow: hidden;
}

.progress-fill {
    height: 100%;
    background: color-mix(in srgb, var(--accent-confirm) 80%, transparent);
    border-radius: var(--radius-sm);
    transition: width 0.2s ease;
}
</style>
