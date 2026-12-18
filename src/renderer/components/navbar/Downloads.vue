<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <PopOutPanel :open="modelValue">
        <Transition name="fade" mode="out-in">
            <div v-if="allDownloads.length || settledGroups.length" class="downloads">
                <TransitionGroup v-if="allDownloads.length" tag="div" class="downloads__list" name="downloads-list">
                    <div v-for="download in allDownloads" :key="download.key" class="downloads__download">
                        <div class="downloads__info">
                            <div class="downloads__name">{{ download.name }}</div>
                            <div class="downloads__type">{{ download.type }}</div>
                        </div>
                        <div v-if="download.queued" class="downloads__waiting">{{ t("lobby.navbar.downloads.queued") }}</div>
                        <div v-else-if="download.phase === 'extracting'" class="downloads__extracting">
                            <Loader :absolute-position="false" />
                            <span>{{ t("lobby.navbar.downloads.extracting") }}</span>
                        </div>
                        <template v-else>
                            <Progress
                                :percent="download.totalBytes < MIN_DOWNLOAD_BYTES ? 0 : downloadPercent(download)"
                                :text="barText(download)"
                                :height="20"
                                themed
                                pulsating
                            />
                            <div class="downloads__detail">{{ detailText(download) }}</div>
                        </template>
                    </div>
                </TransitionGroup>
                <div v-for="group in settledGroups" :key="group.outcome">
                    <div class="downloads__heading">
                        <span class="downloads__title">{{ group.title }}</span>
                        <Button class="slim" @click="clearFinishedDownloads(group.outcome)">{{
                            t("lobby.navbar.downloads.clearAll")
                        }}</Button>
                        <div class="downloads__collapse" @click="toggleCollapsed(group.outcome)">
                            <Icon :icon="collapsed[group.outcome] ? chevronDown : chevronUp" :height="24" />
                        </div>
                    </div>
                    <!-- Pushed to in the order each one ended and shown reversed, so the newest is on top. -->
                    <div v-show="!collapsed[group.outcome]" class="downloads__settled">
                        <div v-for="download in group.downloads" :key="download.key" class="downloads__download">
                            <div class="downloads__info">
                                <div class="downloads__name">{{ download.name }}</div>
                                <div class="downloads__type">{{ download.type }}</div>
                            </div>
                            <div v-if="download.outcome === 'failed'" class="downloads__outcome">
                                <span class="downloads__failed">{{ t("lobby.navbar.downloads.failed") }}</span>
                                <Button class="slim" @click="ensureContent([download.ref])">{{ t("lobby.navbar.downloads.retry") }}</Button>
                            </div>
                            <div v-else class="downloads__outcome">
                                <span class="downloads__complete">{{ t("lobby.navbar.downloads.complete") }}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <div v-else class="flex-row flex-grow flex-center">{{ t("lobby.navbar.downloads.noDownloads") }}</div>
        </Transition>
    </PopOutPanel>
</template>

<script lang="ts" setup>
import { computed, inject, reactive, Ref } from "vue";
import chevronDown from "@iconify-icons/mdi/chevron-down";
import chevronUp from "@iconify-icons/mdi/chevron-up";
import { Icon } from "@iconify/vue";

import Loader from "@renderer/components/common/Loader.vue";
import Button from "@renderer/components/controls/Button.vue";
import Progress from "@renderer/components/common/Progress.vue";
import PopOutPanel from "@renderer/components/navbar/PopOutPanel.vue";
import { useTypedI18n } from "@renderer/i18n";
import { DownloadView, MIN_DOWNLOAD_BYTES, useDownloadProgress } from "@renderer/composables/useDownloadProgress";
import { clearFinishedDownloads, ensureContent } from "@renderer/store/contents.store";
import { SettledOutcome } from "@main/content/content-progress";

const { t } = useTypedI18n();
const { allDownloads, completedDownloads, failedDownloads, downloadPercent, progressText } = useDownloadProgress();

// Failures first, being the ones that still want something doing about them.
const settledGroups = computed(() =>
    [
        { outcome: "failed" as const, title: t("lobby.navbar.downloads.failed"), downloads: failedDownloads.value },
        { outcome: "complete" as const, title: t("lobby.navbar.downloads.finished"), downloads: completedDownloads.value },
    ].filter((group) => group.downloads.length > 0)
);

const collapsed = reactive<Record<SettledOutcome, boolean>>({ complete: false, failed: false });

function toggleCollapsed(outcome: SettledOutcome) {
    collapsed[outcome] = !collapsed[outcome];
}

function barText(download: DownloadView): string {
    if (download.currentBytes === 0) return t("lobby.navbar.downloads.starting");
    return `${(downloadPercent(download) * 100).toFixed(1)}%`;
}

function detailText(download: DownloadView): string {
    if (download.currentBytes === 0) return "";
    return progressText(download);
}

const props = defineProps<{
    modelValue: boolean;
}>();

const emits = defineEmits<{
    (e: "update:modelValue", open: boolean): void;
    (e: "percentChange", newPercent: number): void;
}>();

const toggleMessages = inject<Ref<(open?: boolean, userId?: number) => void>>("toggleMessages")!;
const toggleFriends = inject<Ref<(open?: boolean) => void>>("toggleFriends")!;
const toggleDownloads = inject<Ref<(open?: boolean) => void>>("toggleDownloads")!;

toggleDownloads.value = async (open?: boolean) => {
    if (open) {
        toggleMessages.value(false);
        toggleFriends.value(false);
    }
    emits("update:modelValue", open ?? !props.modelValue);
};
</script>

<style lang="scss" scoped>
.downloads {
    position: absolute;
    inset: 0;
    overflow-y: auto;
    &__list {
        display: flex;
        flex-direction: column;
    }
    &__info {
        display: flex;
        flex-direction: row;
        justify-content: space-between;
    }
    &__heading {
        display: flex;
        align-items: center;
        gap: var(--space-md);
        padding: var(--space-md) var(--space-lg) var(--space-sm);
    }
    &__title {
        flex: 1;
        font-size: var(--font-size-12);
        font-weight: var(--font-weight-bold);
        text-transform: uppercase;
        color: var(--text-secondary);
    }
    &__collapse {
        display: flex;
        cursor: pointer;
    }
    &__settled {
        display: flex;
        flex-direction: column-reverse;
    }
    &__download {
        width: 100%;
        display: flex;
        flex-direction: column;
        padding: var(--space-md) var(--space-lg);
        border: 1px solid var(--line-subtle);
        background: var(--surface-1);
        gap: var(--space-sm);
    }
    &__type {
        text-transform: uppercase;
        font-size: var(--font-size-12);
        font-weight: var(--font-weight-bold);
        color: var(--text-secondary);
    }
    &__detail {
        font-size: var(--font-size-11);
        color: var(--text-secondary);
        // Empty until the first figures arrive, and a row that grows a line the moment they do drags
        // every row under it down with it.
        min-height: 1.2em;
    }
    &__outcome {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-sm);
        font-size: var(--font-size-13);
    }
    &__complete {
        color: var(--text-muted);
    }
    &__failed {
        color: var(--accent-danger-text);
    }
    &__waiting {
        font-size: var(--font-size-13);
        color: var(--text-muted);
    }
    &__extracting {
        display: flex;
        align-items: center;
        gap: var(--space-sm);
        font-size: var(--font-size-13);
        color: var(--text-secondary);
        flex: 1;
    }
}

// Transition
.downloads-list-move {
    transition: all 0.2s ease;
    transition-delay: 0.2s;
}
.downloads-list-enter-active,
.downloads-list-leave-active {
    transition: all 0.2s ease;
}
.downloads-list-enter-from,
.downloads-list-leave-to {
    transform: translate(100%, 0);
}
.downloads-list-leave-active {
    position: absolute;
}
</style>
