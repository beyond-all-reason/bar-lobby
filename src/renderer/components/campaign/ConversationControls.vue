<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
What a player can do with the conversation of a briefing or a debrief: the key hints at the top right, the keys they
name, and the log. Each hint is a button that does what its key does.

- NEXT LINE, Space: asks for the next line (`next`).
- The skip hint, B: asks for the rest to be skipped (`skip`). The screen names it, as a briefing and a debrief skip
  to different places.
- LOG, L: opens and closes the log, a panel listing the lines shown so far in order, each under its speaker's name,
  the latest at the bottom and in view. Escape closes it too, as does a click anywhere off it. While it is open the
  conversation waits: the other two hints are not drawn and their keys do nothing. With no line shown yet there is
  nothing to log, and no LOG hint.

Once the conversation is `over` there is nothing left to step through or skip: those two hints go and their keys do
nothing. LOG stays, as the one place left to read the conversation, and lists every line it is given.

The keys are this screen's for as long as it is drawn (see useScreenKeys). Structure only; every value is a token.
-->

<template>
    <div class="hints">
        <template v-if="!logOpen && !over">
            <button class="hint" type="button" @click="emit('next')">
                {{ t("lobby.campaignFlow.nextLine") }} <UiKeyHint>{{ t("lobby.campaignFlow.keySpace") }}</UiKeyHint>
            </button>
            <button class="hint" type="button" @click="emit('skip')">
                {{ skipLabel }} <UiKeyHint>{{ t("lobby.campaignFlow.keyB") }}</UiKeyHint>
            </button>
        </template>
        <button v-if="lines.length" class="hint" type="button" :aria-expanded="logOpen" @click="logOpen = !logOpen">
            {{ t("lobby.campaignFlow.log") }} <UiKeyHint>{{ t("lobby.campaignFlow.keyL") }}</UiKeyHint>
        </button>
    </div>

    <div v-if="logOpen" class="log" role="dialog" :aria-label="t('lobby.campaignFlow.log')">
        <!-- A click anywhere off the panel closes it, and reaches nothing under it. -->
        <button class="away" type="button" tabindex="-1" :aria-label="t('lobby.campaignFlow.closeLog')" @click="logOpen = false"></button>
        <UiPanel class="sheet" type="deep">
            <header class="head">
                <h2 class="label">{{ t("lobby.campaignFlow.log") }}</h2>
                <button class="hint" type="button" @click="logOpen = false">
                    {{ t("lobby.campaignFlow.closeLog") }} <UiKeyHint>{{ t("lobby.campaignFlow.keyEsc") }}</UiKeyHint>
                </button>
            </header>
            <ol ref="list" class="entries" tabindex="0">
                <li v-for="(entry, index) in lines" :key="index" class="entry">
                    <span class="who">{{ entry.name }}</span>
                    <p class="what">{{ entry.line }}</p>
                </li>
            </ol>
        </UiPanel>
    </div>
</template>

<script lang="ts" setup>
import { nextTick, ref, watch } from "vue";
import UiKeyHint from "@renderer/components/ui/UiKeyHint.vue";
import UiPanel from "@renderer/components/ui/UiPanel.vue";
import { useScreenKeys } from "@renderer/composables/useScreenKeys";
import { useTypedI18n } from "@renderer/i18n";

const props = defineProps<{
    // What the log lists, in order: the lines shown so far, or all of them once the conversation is over.
    lines: readonly { name: string; line: string }[];
    // What the skip hint says. Not needed for a conversation that is over, which has no skip hint.
    skipLabel?: string;
    // The conversation has been said to its end, or skipped.
    over?: boolean;
}>();
const emit = defineEmits<{ next: []; skip: [] }>();

const { t } = useTypedI18n();

const logOpen = ref(false);
defineExpose({ logOpen });
const list = ref<HTMLElement>();

// Opened, the log shows its latest line and takes the keyboard, so the arrow keys scroll it.
watch(logOpen, async (open) => {
    if (!open) return;
    await nextTick();
    if (!list.value) return;
    list.value.scrollTop = list.value.scrollHeight;
    list.value.focus({ preventScroll: true });
});
// With nothing left to list there is no log to keep open.
watch(
    () => props.lines.length,
    (count) => {
        if (!count) logOpen.value = false;
    }
);

useScreenKeys({
    Space: () => {
        if (logOpen.value || props.over) return false;
        emit("next");
    },
    B: () => {
        if (logOpen.value || props.over) return false;
        emit("skip");
    },
    L: () => {
        if (!props.lines.length) return false;
        logOpen.value = !logOpen.value;
    },
    Escape: () => {
        if (!logOpen.value) return false;
        logOpen.value = false;
    },
});
</script>

<style lang="scss" scoped>
.hints {
    position: absolute;
    // Settings stands in the window's top right corner at the window's own scale, whatever the stage's. The hints
    // stop short of it: at the design's inset where that is clear of it, and further in where it is not.
    right: max(var(--briefing-hints-right), calc(var(--top-settings-reserve) / var(--stage-scale, 1)));
    top: var(--briefing-hints-top);
    // Over the log's dimming, so LOG can be pressed to close it.
    z-index: 2;
    // At the window's top right corner.
    translate: var(--pin-right) var(--pin-top);
    display: flex;
    align-items: center;
    gap: var(--briefing-hints-gap);
}

.hint {
    display: inline-flex;
    align-items: center;
    gap: var(--briefing-hint-gap);
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    font-family: var(--overview-font);
    font-size: var(--briefing-hint-size);
    font-weight: var(--briefing-hint-weight);
    letter-spacing: var(--briefing-hint-tracking);
    color: var(--briefing-hint);
    text-transform: var(--briefing-hint-case);
    cursor: pointer;
    // The screen it is on lets clicks through to the scene.
    pointer-events: auto;
}

// Over everything else on the screen.
.log {
    position: absolute;
    inset: 0;
    z-index: 1;
}

.away {
    position: absolute;
    // The whole window, not only the frame.
    inset: var(--pin-top) var(--pin-left);
    margin: 0;
    padding: 0;
    border: 0;
    background: var(--briefing-log-dim);
    cursor: default;
    pointer-events: auto;
}

// Written with the parent in front so the placing wins over the panel's own position.
.log > .sheet {
    position: absolute;
    left: 50%;
    top: var(--briefing-log-top);
    translate: -50% 0;
    width: var(--briefing-log-width);
    box-sizing: border-box;
    font-family: var(--overview-font);
    pointer-events: auto;
}

.head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--briefing-log-gap);
}

.label {
    margin: 0;
    font-size: var(--briefing-label-size);
    font-weight: var(--briefing-label-weight);
    letter-spacing: var(--briefing-label-tracking);
    color: var(--briefing-label);
    text-transform: var(--briefing-label-case);
}

// As tall as its lines up to a limit, and scrolled past it.
.entries {
    display: flex;
    flex-direction: column;
    gap: var(--briefing-log-gap);
    max-height: var(--briefing-log-height);
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
    outline: none;
}

.entry {
    display: flex;
    flex-direction: column;
    gap: var(--briefing-log-entry-gap);
}

.who {
    font-size: var(--briefing-label-size);
    font-weight: var(--briefing-label-weight);
    letter-spacing: var(--briefing-label-tracking);
    color: var(--briefing-log-name);
    text-transform: var(--briefing-label-case);
}

.what {
    margin: 0;
    font-size: var(--overview-text-size);
    line-height: var(--overview-text-line);
    color: var(--briefing-text);
    overflow-wrap: anywhere;
}
</style>
