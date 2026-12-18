<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!-- Signs in through Steam, then asks whether to link a BAR account. Done at once when there is nothing to ask. -->
<template>
    <template v-if="offering">
        <div class="body">{{ t("lobby.components.misc.firstLaunch.linkBody") }}</div>
        <div class="buttons">
            <Button @click="skip">{{ t("lobby.components.misc.initialSetup.skip") }}</Button>
            <Button class="green" @click="accountLinkLogic.start()">{{ t("lobby.components.misc.firstLaunch.link") }}</Button>
        </div>
    </template>
    <template v-else>
        <div class="body">{{ t("lobby.components.misc.firstLaunch.signingIn") }}</div>
        <Loader :absolutePosition="false" />
        <!-- A server that doesn't answer mustn't hold the player here. -->
        <Button @click="emit('done')">{{ t("lobby.components.misc.initialSetup.skip") }}</Button>
    </template>
</template>

<script lang="ts" setup>
import { onMounted, onUnmounted, ref, watch } from "vue";
import Loader from "@renderer/components/common/Loader.vue";
import Button from "@renderer/components/controls/Button.vue";
import { useTypedI18n } from "@renderer/i18n";
import { accountLinkLogic } from "@renderer/logic/account-link";
import { accountLinkStore } from "@renderer/store/account-link.store";

const { t } = useTypedI18n();
const emit = defineEmits<{ (event: "done"): void }>();

const offering = ref(false);
let left = false;
onUnmounted(() => (left = true));

onMounted(async () => {
    const ask = await accountLinkLogic.signInAndCheckOffer();
    if (left) return;
    if (ask) {
        offering.value = true;
    } else {
        emit("done");
    }
});

// The linking itself runs in its own modal. Closing it after a failure comes back here, to try again or skip.
watch(
    () => accountLinkStore.flow.step,
    (step, previous) => {
        if (step === "idle" && previous === "done") emit("done");
    }
);

function skip() {
    accountLinkLogic.dismissOffer();
    emit("done");
}
</script>

<style lang="scss" scoped>
.body {
    max-width: 560px;
    text-align: center;
}

.buttons {
    display: flex;
    flex-direction: row;
    gap: var(--space-md);
}
</style>
