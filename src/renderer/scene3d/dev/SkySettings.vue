<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The sky panel, for development: the stars' look, live. One row of skies to start from, with the buttons that copy the
sky on show and put the pack's back; then every number of the look, a line each (see SettingRow), under a few small
headings that fold shut. What a number does is said when the pointer rests on its name. All of it is in view at once
in a window 1080 high. A number that only the star program needs to hear of follows the slider as it moves; one that
moves or adds stars is taken up when the slider is let go, since making the stars again takes a moment. Nothing is
written to the pack: the copy button gives the text of its sky.json.
-->

<template>
    <aside v-if="modelValue" class="sky-panel">
        <header class="head">
            <span v-tooltip.left="tipOf(SKY_TEXT.intro)" class="title">
                {{ SKY_TEXT.title }}
                <Icon :icon="information" :height="13" />
            </span>
            <div class="close" @click="emit('update:modelValue', false)">
                <Icon :icon="closeThick" :height="16" />
            </div>
        </header>

        <div class="bar">
            <Button
                v-for="preset in SKY_PRESETS"
                :key="preset.id"
                v-tooltip.bottom="tipOf(preset.hint)"
                class="slim"
                :class="{ on: preset.id === presetOnShow }"
                :data-sky="preset.id"
                @click="take(preset.stars)"
            >
                {{ preset.label }}
            </Button>
            <Button
                v-tooltip.bottom="tipOf(copied ? SKY_TEXT.copied : SKY_TEXT.copy)"
                class="slim icon"
                data-sky="copy"
                :aria-label="SKY_TEXT.copy"
                @click="copy"
            >
                <Icon :icon="copied ? check : contentCopy" :height="14" />
            </Button>
            <Button
                v-tooltip.bottom="tipOf(SKY_TEXT.back)"
                class="slim icon"
                data-sky="back"
                :aria-label="SKY_TEXT.back"
                :disabled="!skyTuning.set"
                @click="skyTuning.set = null"
            >
                <Icon :icon="restore" :height="14" />
            </Button>
        </div>
        <p class="hint">
            {{ SKY_TEXT.drawn.replace("{count}", skyTuning.drawn.toLocaleString("en")) }} ·
            {{ skyTuning.set ? SKY_TEXT.changed : SKY_TEXT.asPack }}
        </p>

        <section v-for="group in SKY_GROUPS" :key="group.title">
            <h2 @click="shut[group.title] = !shut[group.title]">
                {{ group.title }}
                <span>{{ shut[group.title] ? "+" : "−" }}</span>
            </h2>
            <template v-if="!shut[group.title]">
                <SettingRow
                    v-for="lever in group.levers"
                    :key="lever.key"
                    :name="lever.name"
                    :hint="lever.hint"
                    hintSide="left"
                    :changed="now[lever.key] !== skyTuning.fromPack[lever.key]"
                    :modelValue="dragged[lever.key] ?? now[lever.key]"
                    commitOnRelease
                    :min="SKY_LIMITS[lever.key].least"
                    :max="SKY_LIMITS[lever.key].most"
                    :step="SKY_LIMITS[lever.key].step"
                    :data-sky="lever.key"
                    @preview="(value: number) => preview(lever.key, value)"
                    @update:modelValue="(value: number) => put(lever.key, value)"
                />
            </template>
        </section>

        <section>
            <h2 @click="shut.seed = !shut.seed">
                {{ SKY_TEXT.seed }}
                <span>{{ shut.seed ? "+" : "−" }}</span>
            </h2>
            <div v-if="!shut.seed" class="seed">
                <SettingRow
                    :name="SKY_TEXT.seedName"
                    :hint="SKY_TEXT.seedHint"
                    hintSide="left"
                    :changed="now.seed !== skyTuning.fromPack.seed"
                    :modelValue="dragged.seed ?? now.seed"
                    commitOnRelease
                    :min="SKY_LIMITS.seed.least"
                    :max="SKY_LIMITS.seed.most"
                    :step="1"
                    data-sky="seed"
                    @preview="(value: number) => preview('seed', value)"
                    @update:modelValue="(value: number) => put('seed', value)"
                />
                <Button
                    v-tooltip.left="tipOf(SKY_TEXT.another)"
                    class="slim icon"
                    data-sky="another"
                    :aria-label="SKY_TEXT.another"
                    @click="put('seed', (now.seed + 1) % (SKY_LIMITS.seed.most + 1))"
                >
                    <Icon :icon="dice" :height="14" />
                </Button>
            </div>
        </section>
    </aside>
</template>

<script lang="ts" setup>
import { Icon } from "@iconify/vue";
import check from "@iconify-icons/mdi/check";
import closeThick from "@iconify-icons/mdi/close-thick";
import contentCopy from "@iconify-icons/mdi/content-copy";
import dice from "@iconify-icons/mdi/dice-5-outline";
import information from "@iconify-icons/mdi/information-outline";
import restore from "@iconify-icons/mdi/restore";
import vTooltip from "primevue/tooltip";
import { computed, reactive, ref } from "vue";
import Button from "@renderer/components/controls/Button.vue";
import SettingRow from "@renderer/scene3d/dev/SettingRow.vue";
import { SKY_GROUPS, SKY_TEXT } from "@renderer/scene3d/dev/skyText";
import { SKY_LIMITS, SKY_PRESETS, sameSky, skyText, skyTuning } from "@renderer/scene3d/sky";
import type { SkyKey, SkyStars } from "@renderer/scene3d/sky";

defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ "update:modelValue": [open: boolean] }>();

/** The numbers on show: the panel's own once anything has been changed, else the pack's. */
const now = computed<SkyStars>(() => skyTuning.set ?? skyTuning.fromPack);
/** Where a slider being dragged stands, for those whose number is only taken up when it is let go. */
const dragged = reactive<Partial<Record<SkyKey, number>>>({});
const presetOnShow = computed(() => SKY_PRESETS.find((preset) => sameSky(preset.stars, now.value))?.id);
const copied = ref(false);
/** The headings folded shut, by their titles. All are open at first: the whole panel fits a window 1080 high. */
const shut = reactive<Record<string, boolean>>({});
/** A hint as the tooltip takes it, in the development panels' own size. */
const tipOf = (value: string) => ({ value, class: "scene-dev-tip" });

/** Always a new object, never a change in place: that is how the stage knows the numbers have changed. */
function take(stars: SkyStars) {
    skyTuning.set = { ...stars };
}

function put(key: SkyKey, value: number) {
    delete dragged[key];
    if (!Number.isFinite(value)) return;
    const limit = SKY_LIMITS[key];
    const within = Math.min(limit.most, Math.max(limit.least, limit.whole ? Math.round(value) : value));
    if (within !== now.value[key]) take({ ...now.value, [key]: within });
}

/** A slider on the move. A number the stage can take up at once is given to it; the others wait to be let go. */
function preview(key: SkyKey, value: number) {
    if (SKY_LIMITS[key].live) put(key, value);
    else dragged[key] = value;
}

async function copy() {
    await navigator.clipboard.writeText(skyText(now.value));
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
}
</script>

<style lang="scss" scoped>
.sky-panel {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    // Over the screens and over the debug sidebar it is opened from, which is at this side; the camera panel is at the other.
    z-index: 16;
    width: 360px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: var(--space-sm) var(--space-md) var(--space-md);
    border-left: 1px solid var(--line-strong);
    background: var(--bg);
    box-shadow: -5px 0 5px var(--shadow-3);
    font-size: var(--font-size-12);
    line-height: 1.35;
    // The share of a row its name takes: see .seed, which must agree.
    --setting-name-width: 38%;
}

.head {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
}

.title {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    margin-right: auto;
    font-size: var(--font-size-14);
    font-weight: var(--font-weight-semibold);
    letter-spacing: var(--letter-spacing-wide);
    svg {
        opacity: 0.5;
    }
}

.close {
    display: flex;
    cursor: pointer;
    opacity: 0.6;
    &:hover {
        opacity: 1;
    }
}

.hint {
    margin: 0;
    font-size: var(--font-size-11);
    color: var(--text-muted);
}

// The skies to start from, then copy and back, all on the one line.
.bar {
    display: flex;
    gap: 4px;
    > * {
        flex: 1 1 auto;
    }
    :deep(.button.slim) {
        height: 24px;
        font-size: var(--font-size-12);
        .p-button {
            padding: 0 5px;
        }
    }
    // The sky on show, when it is one of those offered.
    :deep(.button.on) {
        border-color: var(--text-primary);
        .p-button {
            color: var(--text-primary);
        }
    }
}

// A button that is only a small picture: what it does is said when the pointer rests on it.
:deep(.button.icon) {
    flex: 0 0 26px;
    height: 24px;
    .p-button {
        padding: 0;
    }
}

section {
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--line-subtle);
    padding-top: 3px;
}

// A heading: small, and a click folds what is under it away.
h2 {
    display: flex;
    justify-content: space-between;
    margin: 0;
    font-size: var(--font-size-11);
    font-weight: var(--font-weight-semibold);
    letter-spacing: var(--letter-spacing-wide);
    text-transform: uppercase;
    color: var(--text-muted);
    cursor: pointer;
    user-select: none;
    &:hover {
        color: var(--text-primary);
    }
}

// Which sky: its number, and beside it the button for another. The row is that button and its gap (30px) shorter
// than the others, so its name is given that much more of it and its slider starts where theirs do.
.seed {
    display: flex;
    align-items: center;
    gap: 4px;
    --setting-name-width: calc((100% + 30px) * 0.38);
    > :first-child {
        flex: 1;
    }
}
</style>
