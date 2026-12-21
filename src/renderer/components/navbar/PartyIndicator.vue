<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
The party indicator: a button in the top right cluster for as long as the player is in a party or holds an invite to
one, which opens the party view. Nothing else in the client leads there, so it also stands beside the lone Settings
button on the screens that put the rest of the cluster away.
-->

<template>
    <!-- The button stands inside an element of its own so the cluster's look for its plain icon buttons does not reach it. -->
    <div v-if="shown" class="party-indicator">
        <Button class="slim green" @click="openPartyView">
            <Icon :icon="icon" />
            <span class="padding-sm">{{ label }}</span>
        </Button>
    </div>
</template>

<script lang="ts" setup>
import { Icon } from "@iconify/vue";
import accountGroup from "@iconify-icons/mdi/account-group";
import bellAlert from "@iconify-icons/mdi/bell-alert";
import { computed } from "vue";
import { useRouter } from "vue-router";
import Button from "@renderer/components/controls/Button.vue";
import { useTypedI18n } from "@renderer/i18n";
import { chatStore } from "@renderer/store/chat.store";
import { connectionStore } from "@renderer/store/connection.store";
import { partyStore, PlayersPartyState } from "@renderer/store/party.store";

// The party view's route, from its place in the views folder.
const PARTY_VIEW = "/profile/party";

const { t } = useTypedI18n();
const router = useRouter();

const shown = computed(
    () => partyStore.state !== PlayersPartyState.None && router.currentRoute.value.path !== PARTY_VIEW && !connectionStore.isReconnecting
);

const label = computed(() => {
    const invited = partyStore.state === PlayersPartyState.InvitedOnly || partyStore.state === PlayersPartyState.JoinedAndInvited;
    return invited ? t("lobby.navbar.partyPopout.invited") : t("lobby.navbar.partyPopout.party");
});

// A bell while there is something the player has not seen: a message in the party's chat, or news of any party.
const icon = computed(() => {
    const lastMessage = partyStore.activeParty ? chatStore.partyChats.get(partyStore.activeParty)?.at(-1) : undefined;
    const unseenMessage = !!lastMessage && !lastMessage.seen;
    const unseenParty = [...partyStore.parties.values()].some((party) => !party.seen);
    return unseenMessage || unseenParty ? bellAlert : accountGroup;
});

function openPartyView() {
    router.push(PARTY_VIEW);
}
</script>

<style lang="scss" scoped>
.party-indicator {
    display: flex;
    box-shadow: 0 4px 8px var(--shadow-1);
}
</style>
