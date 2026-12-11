<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div class="fullwidth anchor">
        <div class="progress-bar-outer">
            <DownloadProgress :maps="maps" :engines="engines" :games="games" :height="600"></DownloadProgress>
        </div>
        <Button
            v-if="isDownloading"
            class="gray quick-download-button fullwidth"
            :class="$props.class != undefined ? $props.class : ''"
            @input.stop
            style="min-height: unset"
            >{{ t("lobby.components.controls.downloadContentButton.downloading") }}</Button
        >
        <button
            v-else-if="ready || missing === undefined"
            class="quick-play-button fullwidth"
            :class="$props.class != undefined ? $props.class : ''"
            :disabled="disabled || !ready"
            @click="onClick"
        >
            <slot />
        </button>
        <Button
            v-else-if="needsGameFilesVerified"
            class="red quick-download-button fullwidth"
            :class="$props.class != undefined ? $props.class : ''"
            disabled
            style="min-height: unset"
            >{{ t("lobby.components.controls.downloadContentButton.verifyGameFiles") }}</Button
        >
        <Button
            v-else-if="mapUnavailable"
            class="red quick-download-button fullwidth"
            :class="$props.class != undefined ? $props.class : ''"
            disabled
            style="min-height: unset"
            >{{ t("lobby.components.controls.downloadContentButton.mapUnavailable") }}</Button
        >
        <Button
            v-else
            class="red quick-download-button fullwidth"
            :class="$props.class != undefined ? $props.class : ''"
            :disabled="contentsStore.isPathChanging"
            @click="beginDownload"
            style="min-height: unset"
            >{{ t("lobby.components.controls.downloadContentButton.download") }}</Button
        >
    </div>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import Button from "@renderer/components/controls/Button.vue";
import { ButtonProps } from "primevue/button";
import DownloadProgress from "@renderer/components/common/DownloadProgress.vue";
import { useTypedI18n } from "@renderer/i18n";
import { ensureContent } from "@renderer/logic/contents";
import { contentRefs, contentsStore, inFlightFor } from "@renderer/store/contents.store";
import { useMissingContent } from "@renderer/composables/useMissingContent";
import { editionLogic } from "@renderer/logic/edition";
import { isInProgress } from "@main/content/content-state";

const { t } = useTypedI18n();

export interface Props extends /* @vue-ignore */ ButtonProps {
    disabled?: boolean;
    class?: string;
    onClick?: (event: MouseEvent) => void;
    maps?: readonly string[];
    engines?: readonly string[];
    games?: readonly string[];
}
const { maps = [], engines = [], games = [] } = defineProps<Props>();

const emit = defineEmits(["downloads-started", "downloads-complete"]);

const refs = computed(() => contentRefs({ maps, engines, games }));

// Undefined until the first answer comes back. Meanwhile the play button shows but stays disabled, so the
// button never offers to play unchecked content, nor flashes a download or verify prompt for content
// that turns out to be installed.
const missing = useMissingContent(refs);

const ready = computed(() => missing.value?.length === 0);

const unacquirable = computed(() => missing.value?.filter((ref) => !editionLogic.canAcquire(ref.type)) ?? []);

// A missing engine or game means a damaged install. Checked first, since verifying the files is the
// only thing that helps then.
const needsGameFilesVerified = computed(() => unacquirable.value.some((ref) => ref.type !== "map"));

// A map that was never part of the install cannot be had at all. Anything else missing alongside it
// still is not offered for download, since playing would need the map regardless.
const mapUnavailable = computed(() => unacquirable.value.length > 0);

const isDownloading = computed(() => inFlightFor(refs.value).some(isInProgress));

async function beginDownload() {
    emit("downloads-started");
    try {
        await ensureContent(refs.value);
    } finally {
        emit("downloads-complete");
    }
}
</script>

<style lang="scss" scoped>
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
.anchor {
    anchor-name: --anchor;
}
.progress-bar-outer {
    position: fixed;
    position-area: top span-all;
    position-anchor: --anchor;
    width: anchor-size(width);
    height: anchor-size(height);
    transform: translateY(100%);
    overflow: hidden;
}

.large {
    align-self: center;
    //width: 500px;
    text-transform: uppercase;
    font-family: var(--font-display);
    font-weight: var(--font-weight-bold);
    font-size: var(--font-size-32);
    padding: var(--space-xl) var(--space-4xl);
    text-align: center;
}
</style>
