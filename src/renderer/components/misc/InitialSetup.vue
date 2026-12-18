<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="initial-setup fullsize flex-center">
        <template v-if="state === 'language-selection'">
            <h1>{{ t("lobby.components.misc.initialSetup.title") }}</h1>
            <h4>
                <span>
                    <Icon :icon="language" />
                    {{ t("lobby.navbar.settings.language") }}
                </span>
            </h4>
            <div class="padding-xl">
                <Select
                    :modelValue="settingsStore.language"
                    @update:modelValue="(language: string) => settingsLogic.update({ language })"
                    :options="localeOptions"
                    optionLabel="label"
                    optionValue="value"
                />
            </div>
            <Button class="green" @click="confirmLanguageSelection">{{ t("lobby.components.misc.initialSetup.continue") }}</Button>
        </template>
        <template v-else-if="state === 'path-selection'">
            <h1>{{ t("lobby.components.misc.initialSetup.title") }}</h1>
            <h4>{{ t("lobby.components.misc.initialSetup.selectAssetsPathDescription") }}</h4>
            <div class="path-selector">
                <Textbox :model-value="selectedPath" readonly />
                <Button @click="browseForFolder">{{ t("lobby.components.misc.initialSetup.browse") }}</Button>
            </div>
            <h4 v-if="pathError" class="status-error">{{ pathError }}</h4>
            <Button class="green" @click="confirmPath">{{ t("lobby.components.misc.initialSetup.continue") }}</Button>
        </template>
        <template v-else>
            <h1>{{ t(titleKey) }}</h1>
            <h4 :class="{ 'status-error': stepError, 'status-warning': stepRetrying }">{{ text }}</h4>
            <Progress :percent="overallProgress" :height="40" style="width: 70%" themed pulsating />
            <template v-if="isDownloadPhase">
                <div class="action-slot">
                    <template v-if="stepError">
                        <Button class="green" @click="retryCurrentStep">{{ t("lobby.components.misc.initialSetup.retry") }}</Button>
                        <Button v-if="canSkipCurrentStep" class="red" @click="skipCurrentStep">{{
                            t("lobby.components.misc.initialSetup.skip")
                        }}</Button>
                    </template>
                    <template v-else>
                        <div v-if="isExtracting" class="initial-setup__detail">
                            <Loader class="initial-setup__spinner" :absolute-position="false" />
                            <span>{{ t("lobby.navbar.downloads.extracting") }}</span>
                        </div>
                        <div v-else-if="currentDownload" class="initial-setup__detail initial-setup__detail--text">
                            {{ progressDetail }}
                        </div>
                        <div v-else class="initial-setup__detail">
                            <Loader class="initial-setup__spinner" :absolute-position="false" />
                        </div>
                    </template>
                </div>
                <div v-if="canPlayOffline" class="play-offline-action">
                    <Button class="blue" @click="skipAllSteps">{{ t("lobby.components.misc.initialSetup.playOffline") }}</Button>
                </div>
            </template>
            <div v-else-if="installationIncomplete" class="action-slot">
                <Button class="red" @click="quitToDesktop">{{ t("lobby.components.misc.initialSetup.quitToDesktop") }}</Button>
            </div>
        </template>
    </div>
</template>

<script lang="ts" setup>
import { delay } from "$/jaz-ts-utils/delay";
import { randomFromArray } from "$/jaz-ts-utils/object";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useTypedI18n, type TranslationKey } from "@renderer/i18n";
import Button from "@renderer/components/controls/Button.vue";
import Textbox from "@renderer/components/controls/Textbox.vue";
import Loader from "@renderer/components/common/Loader.vue";
import Progress from "@renderer/components/common/Progress.vue";
import { audioApi } from "@renderer/audio/audio";
import { fontFiles } from "@renderer/assets/assetFiles";
import { brandingLogic } from "@renderer/logic/branding";
import { currentBackground } from "@renderer/logic/background";
import { themeLogic } from "@renderer/logic/theme";
import { fetchMissingMapImages, initMapsStore, syncMapsMetadata } from "@renderer/store/maps.store";
import { initReplaysStore } from "@renderer/store/replays.store";
import { db, initDb } from "@renderer/store/db";
import { configStore } from "@renderer/store/config.store";
import { initBattleStore } from "@renderer/store/battle.store";
import { defaultEngineInstalled, installedEngineVersions } from "@renderer/store/engine.store";
import { downloadGame, gameStore } from "@renderer/store/game.store";
import { contentsStore } from "@renderer/store/contents.store";
import { isInProgress } from "@main/content/content-state";
import { useDownloadProgress } from "@renderer/composables/useDownloadProgress";
import { settingsLogic } from "@renderer/logic/settings";
import { settingsStore } from "@renderer/store/settings.store";
import { infosStore } from "@renderer/store/infos.store";
import { editionLogic } from "@renderer/logic/edition";
import { diskSpaceLogic } from "@renderer/logic/disk-space";
import { insufficientSpaceOf, type InsufficientSpace } from "@shared/disk-space";
import { autoUpdaterApi } from "@renderer/api/auto-updater";
import { barNavigationApi } from "@renderer/api/bar-navigation";
import { contentApi } from "@renderer/api/content";
import { engineApi } from "@renderer/api/engine";
import { mapsApi } from "@renderer/api/maps";
import { pathsApi } from "@renderer/api/paths";
import Select from "@renderer/components/controls/Select.vue";
import { Icon } from "@iconify/vue";
import language from "@iconify-icons/mdi/language";

import { useLocaleOptions } from "@renderer/composables/useLocaleOptions";

const { localeOptions } = useLocaleOptions();
const { t } = useTypedI18n();

let resolveLanguageSelection: (() => void) | undefined;

const PRELOAD_WEIGHT = 0.05;
const DOWNLOAD_FILL = 0.8;
const AUTO_RETRY_ATTEMPTS = 3;
const AUTO_RETRY_DELAY_MS = 2000;
const { allDownloads, totalDownloadPercent, progressText } = useDownloadProgress();

const emit = defineEmits(["complete"]);

interface DownloadStage {
    id: "engine" | "game" | "maps" | "update";
    label: string;
    weight: number;
    canSkip: () => boolean;
    run: () => Promise<void>;
}

const titleKey = ref<TranslationKey>("lobby.components.misc.preloader.loading");
const text = ref("");
const state = ref<"language-selection" | "path-selection" | "engine" | "game" | "maps" | "update">("engine");
const selectedPath = ref("");
const pathError = ref("");
const isDownloadPhase = ref(false);
const stepError = ref("");
const stepRetrying = ref(false);
const canSkipCurrentStep = ref(false);
// Verifying the game files in Steam needs the client closed, so quitting is the only way forward.
const installationIncomplete = ref(false);

// Playing offline without an engine and a game is not playing anything: every launch path needs both,
// and nothing else in the client can fetch them once this screen has been left behind. Any installed
// engine counts, so a player whose client just bumped its default is not held here by that alone.
const hasEngine = () => installedEngineVersions.value.length > 0;
const hasGame = () => gameStore.availableGameVersions.size > 0;
const hasEngineAndGame = () => hasEngine() && hasGame();
const canPlayOffline = computed(hasEngineAndGame);

const overallProgress = ref(0);
let stageStart = 0;
let stageEnd = 0;
let currentStage: DownloadStage | null = null;

let resolvePathConfirm: (() => void) | undefined;

const currentDownload = computed(() => allDownloads.value[0] ?? null);
const isExtracting = computed(() => currentDownload.value?.phase === "extracting");

const progressDetail = computed(() => {
    const download = currentDownload.value;
    if (!download || download.currentBytes === 0) return t("lobby.navbar.downloads.starting");
    return progressText(download);
});

// Single source of truth for "stop". Play Offline aborts; steps race against the signal.
const abortController = new AbortController();
const { signal: abortSignal } = abortController;

function abortPromise(): Promise<never> {
    return new Promise((_, reject) => {
        const err = () => reject(new DOMException("Setup aborted", "AbortError"));
        if (abortSignal.aborted) return err();
        abortSignal.addEventListener("abort", err, { once: true });
    });
}

let resolveStepError: ((action: "retry" | "skip") => void) | null = null;

// Set when the current attempt failed for want of disk space, which retrying cannot fix until the user
// frees some. Heard from main as well as read off the error, since the game download's store swallows
// the error it failed with.
let outOfSpace: InsufficientSpace | undefined;
const stopHearingOutOfSpace = contentApi.onInsufficientSpace((shortfall) => {
    outOfSpace = shortfall;
});

function waitForUserAction(): Promise<"retry" | "skip"> {
    return new Promise((resolve) => {
        resolveStepError = resolve;
    });
}

function retryCurrentStep() {
    if (resolveStepError) {
        stepError.value = "";
        resolveStepError("retry");
        resolveStepError = null;
    }
}

function skipCurrentStep() {
    if (resolveStepError) {
        stepError.value = "";
        resolveStepError("skip");
        resolveStepError = null;
    }
}

function quitToDesktop() {
    window.close();
}

function skipAllSteps() {
    if (!hasEngineAndGame()) {
        return;
    }

    abortController.abort();
    if (resolveStepError) {
        stepError.value = "";
        resolveStepError("skip");
        resolveStepError = null;
    }
}

let extractionTimer: ReturnType<typeof setInterval> | null = null;

watch(isExtracting, (nowExtracting) => {
    if (nowExtracting) {
        if (currentStage?.id === "engine") {
            text.value = t("lobby.components.misc.initialSetup.installingEngine");
        } else if (currentStage?.id === "game") {
            text.value = t("lobby.components.misc.initialSetup.installingGame");
        }
        const extractionEnd = stageEnd;
        extractionTimer = setInterval(() => {
            const remaining = extractionEnd - overallProgress.value;
            if (remaining > 0.005) {
                overallProgress.value += remaining * 0.03;
            }
        }, 200);
    } else if (extractionTimer) {
        clearInterval(extractionTimer);
        extractionTimer = null;
    }
});

// Surface a download that pr-downloader has restarted as "retrying" status text.
watch(
    () => contentsStore.inFlight.some((state) => isInProgress(state) && state.attempts > 1),
    (retrying) => {
        if (stepError.value || !currentStage) return;
        if (retrying) {
            stepRetrying.value = true;
            text.value = t("lobby.components.misc.initialSetup.stepRetrying", { step: currentStage.label });
        } else if (stepRetrying.value) {
            stepRetrying.value = false;
            text.value = currentStage.label;
        }
    }
);

watch(totalDownloadPercent, (pct) => {
    const newVal = stageStart + (stageEnd - stageStart) * DOWNLOAD_FILL * pct;
    if (newVal > overallProgress.value) {
        overallProgress.value = newVal;
    }
});

onUnmounted(() => {
    if (extractionTimer) clearInterval(extractionTimer);
    stopHearingOutOfSpace();
});

// A stage that only sometimes downloads starts out naming what it always does, and names the download
// once one actually starts, so nobody is told something is downloading when nothing is. Each attempt
// sets its opening label again, so a retry does not inherit the last attempt's.
function relabelStage(stage: DownloadStage, label: string) {
    stage.label = label;
    if (currentStage !== stage || stepError.value) {
        return;
    }

    text.value = stepRetrying.value ? t("lobby.components.misc.initialSetup.stepRetrying", { step: label }) : label;
}

function beginStage(start: number, end: number) {
    stageStart = start;
    stageEnd = end;
}

function completeStage() {
    overallProgress.value = stageEnd;
}

currentBackground.value = randomFromArray([...brandingLogic.backgroundPool()]);
themeLogic.init();

// Keys, not strings: these are defined before the user picks a language.
const preloadSteps: [TranslationKey, () => Promise<unknown>][] = [
    ["lobby.components.misc.preloader.loadingFonts", loadAllFonts],
    ["lobby.components.misc.preloader.initializingIndexDB", initDb],
    ["lobby.components.misc.preloader.initializingMaps", initMapsStore],
    ["lobby.components.misc.preloader.initializingReplays", initReplaysStore],
];

const preloadStepWeight = PRELOAD_WEIGHT / preloadSteps.length;

async function attemptStage(stage: DownloadStage): Promise<"done" | "aborted" | "failed"> {
    try {
        await Promise.race([stage.run(), abortPromise()]);
        return "done";
    } catch (error) {
        if (abortSignal.aborted) return "aborted";
        console.error(`Setup step "${stage.label}" failed:`, error);
        outOfSpace ??= insufficientSpaceOf(error);
        return "failed";
    }
}

async function runStage(stage: DownloadStage): Promise<boolean> {
    currentStage = stage;

    // First pass: one attempt plus AUTO_RETRY_ATTEMPTS-1 auto-retries.
    // After that, hand control to the user via Retry/Skip; each manual Retry
    // runs a SINGLE attempt before re-prompting, so the button comes back fast.
    let isManualRetry = false;
    while (!abortSignal.aborted) {
        const maxAttempts = isManualRetry ? 1 : AUTO_RETRY_ATTEMPTS;

        let result: "done" | "aborted" | "failed" = "failed";
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            if (abortSignal.aborted) return false;

            const retrying = isManualRetry || attempt > 0;
            stepRetrying.value = retrying;
            text.value = retrying ? t("lobby.components.misc.initialSetup.stepRetrying", { step: stage.label }) : stage.label;

            if (attempt > 0) {
                try {
                    await delay(AUTO_RETRY_DELAY_MS, abortSignal);
                } catch {
                    return false;
                }
            }

            outOfSpace = undefined;
            result = await attemptStage(stage);
            if (result !== "failed" || outOfSpace) break;
        }

        if (result === "done") {
            stepRetrying.value = false;
            return true;
        }
        if (result === "aborted") return false;

        stepRetrying.value = false;
        text.value = outOfSpace
            ? diskSpaceLogic.describe(outOfSpace)
            : t("lobby.components.misc.initialSetup.stepFailed", { step: stage.label });
        stepError.value = "failed";
        canSkipCurrentStep.value = stage.canSkip();

        const action = await waitForUserAction();
        if (action === "skip") return false;
        isManualRetry = true;
    }
    return false;
}

async function browseForFolder() {
    try {
        const chosen = await pathsApi.selectFolder();
        if (chosen) {
            pathError.value = "";
            selectedPath.value = chosen;
        }
    } catch {
        pathError.value = t("lobby.components.misc.initialSetup.pathUnusable");
    }
}

async function confirmPath() {
    pathError.value = "";

    try {
        await pathsApi.changePath(selectedPath.value);
    } catch {
        pathError.value = t("lobby.components.misc.initialSetup.pathUnusable");

        return;
    }

    resolvePathConfirm?.();
}
function confirmLanguageSelection() {
    resolveLanguageSelection?.();
}

onMounted(async () => {
    console.debug("Initial setup");
    // Phase 0: Language selection
    if (!settingsStore.language) {
        state.value = "language-selection";
        const detectedLanguage = Intl.DateTimeFormat().resolvedOptions().locale.split("-")[0];
        const supported = localeOptions.value.some((option) => option.value === detectedLanguage);
        settingsLogic.update({ language: supported ? detectedLanguage : "en" });
        await new Promise<void>((resolve) => {
            resolveLanguageSelection = resolve;
        });
        state.value = "engine";
    }

    // Phase 1: Preload (local-first; failures degrade gracefully inside each step)
    for (const [labelKey, thing] of preloadSteps) {
        if (abortSignal.aborted) break;
        text.value = t(labelKey);
        try {
            await thing();
        } catch (error) {
            console.warn(`Preload step "${labelKey}" failed`, error);
        }
        overallProgress.value += preloadStepWeight;
    }
    audioApi.load();
    barNavigationApi.signalReady();
    overallProgress.value = PRELOAD_WEIGHT;

    // Phase 2: Downloads
    isDownloadPhase.value = true;
    titleKey.value = "lobby.components.misc.initialSetup.title";

    if (editionLogic.isInstallationIncomplete({ engine: hasEngine(), game: hasGame() })) {
        isDownloadPhase.value = false;
        installationIncomplete.value = true;
        stepError.value = "incomplete";
        text.value = t("lobby.components.misc.initialSetup.installationIncomplete");
        return;
    }

    const needsEngine = installedEngineVersions.value.length === 0;

    if (needsEngine && infosStore.features.changeAssetsPath) {
        selectedPath.value = await pathsApi.getCurrentAssetsPath().catch(() => "");
        state.value = "path-selection";
        await new Promise<void>((resolve) => {
            resolvePathConfirm = resolve;
        });
        state.value = "engine";
    }

    const stageEnabled: Record<DownloadStage["id"], boolean> = {
        engine: editionLogic.canAcquire("engine"),
        game: editionLogic.canAcquire("game"),
        maps: true,
        update: infosStore.features.selfUpdate,
    };

    const allStages: DownloadStage[] = [
        {
            id: "engine",
            label: t("lobby.components.misc.initialSetup.downloadingEngine"),
            weight: 1,
            canSkip: () => installedEngineVersions.value.length > 0,
            async run() {
                if (!defaultEngineInstalled.value) {
                    await engineApi.downloadEngine();
                }
            },
        },
        {
            id: "game",
            label: t("lobby.components.misc.initialSetup.downloadingGame"),
            weight: 8,
            canSkip: () => gameStore.availableGameVersions.size > 0,
            async run() {
                if (gameStore.availableGameVersions.size > 0) {
                    return;
                }
                await contentApi.preloadPool();
                await downloadGame(configStore.latestGameVersion);
                if (gameStore.selectedGameVersion === undefined) {
                    throw new Error("Game download did not complete successfully");
                }
            },
        },
        {
            id: "maps",
            label: t("lobby.components.misc.initialSetup.updatingMapList"),
            weight: 2,
            canSkip: () => true,
            async run() {
                relabelStage(this, t("lobby.components.misc.initialSetup.updatingMapList"));
                try {
                    await syncMapsMetadata();
                } catch (error) {
                    console.warn("Failed to sync maps metadata, continuing with cached data", error);
                }
                const installedMaps = await db.maps.filter((m) => m.isInstalled === true).count();
                if (installedMaps === 0 && editionLogic.canAcquire("map")) {
                    relabelStage(this, t("lobby.components.misc.initialSetup.downloadingMaps"));
                    await mapsApi.downloadMaps([...configStore.defaultMaps]);
                }
                try {
                    await fetchMissingMapImages();
                } catch (error) {
                    console.warn("Failed to fetch missing map images", error);
                }
            },
        },
        {
            id: "update",
            label: t("lobby.components.misc.initialSetup.checkingForUpdates"),
            weight: 1,
            canSkip: () => true,
            async run() {
                relabelStage(this, t("lobby.components.misc.initialSetup.checkingForUpdates"));
                const updateAvailable = await autoUpdaterApi.checkForUpdates();
                if (updateAvailable) {
                    relabelStage(this, t("lobby.components.misc.initialSetup.downloadingUpdate"));
                    await autoUpdaterApi.downloadUpdate();
                    await autoUpdaterApi.installUpdates();
                }
            },
        },
    ];
    const stages = allStages.filter((stage) => stageEnabled[stage.id]);

    const totalWeight = stages.reduce((sum, s) => sum + s.weight, 0);
    let cursor = PRELOAD_WEIGHT;

    for (const stage of stages) {
        if (abortSignal.aborted) break;
        const stageSize = (1 - PRELOAD_WEIGHT) * (stage.weight / totalWeight);
        beginStage(cursor, cursor + stageSize);
        await runStage(stage);
        completeStage();
        cursor += stageSize;
    }

    overallProgress.value = 1;

    // Holding the user on a finished progress bar is worse than entering with a battle store that has
    // to recover on its own, and this screen has no way back once every stage has run.
    try {
        await initBattleStore();
    } catch (error) {
        console.error("Battle store failed to initialise", error);
    }

    emit("complete");
});

async function loadAllFonts() {
    const promises: Promise<unknown>[] = [];
    for (const fontFile of Object.values(fontFiles)) {
        promises.push(loadFont(fontFile));
    }
    // A broken font in the install's branding should not stop the client from starting.
    for (const fontFile of brandingLogic.fonts()) {
        promises.push(loadFont(fontFile).catch((error) => console.warn("Could not load branding font", fontFile, error)));
    }
    await Promise.all(promises);
}

// Files are named Family-weight-style. A bar:// URL carries its path percent-encoded, and a family
// may contain spaces, so the name is decoded before it is split.
async function loadFont(url: string) {
    const fileName = decodeURIComponent(url).split(/[\\/]/).pop()!.split(".")[0];
    const [family, weight, style] = fileName.split("-");
    const font = new FontFace(family, `url(${url})`, { weight, style });
    document.fonts.add(font);
    return font.load();
}
</script>

<style lang="scss" scoped>
.initial-setup {
    flex-direction: column;
    gap: var(--space-md);
    text-shadow: 0 0 6px var(--highlight-3);

    &__detail {
        display: flex;
        align-items: center;
        gap: var(--space-md);
        font-size: var(--font-size-16);
        color: var(--text-secondary);
        margin-top: var(--space-sm);

        &--text {
            font-size: var(--font-size-14);
        }
    }

    &__spinner {
        width: 32px;
        height: 32px;
        display: flex;
        align-items: center;
        justify-content: center;

        :deep(.loader) {
            padding: 0;
        }

        :deep(.la-ball-clip-rotate-multiple) {
            width: 32px;
            height: 32px;
        }
    }
}

.status-error {
    color: var(--accent-danger-text);
}

.status-warning {
    color: var(--state-limited);
}

.action-slot {
    display: flex;
    gap: var(--space-md);
    min-height: 32px;
    align-items: center;
    justify-content: center;
}

.play-offline-action {
    margin-top: var(--space-lg);
}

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
</style>
