<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->
<template>
    <div class="party-member">
        <div class="flex-row">
            <span class="margin-right-md margin-left-md">{{ user?.username ?? userId }}</span>
            <Button v-if="showKickButton" @click="kickUser" class="red" v-tooltip.left="t('lobby.views.party.kickMember')"
                ><Icon :icon="accountOff"
            /></Button>
            <Button
                v-if="user && userId !== me.userId"
                @click="reportUser"
                class="margin-left-sm"
                v-tooltip.left="t('lobby.components.user.reportUser.menuLabel')"
            >
                <ReportUserIcon />
            </Button>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import { partyLogic } from "@renderer/logic/party";
import { alertRequestFailure } from "@renderer/utils/alert-request-failure";
import { db } from "@renderer/store/db";
import Button from "@renderer/components/controls/Button.vue";
import { Icon } from "@iconify/vue";
import accountOff from "@iconify-icons/mdi/account-off";
import ReportUserIcon from "@renderer/components/user/ReportUserIcon.vue";
import { useTypedI18n } from "@renderer/i18n";
import { useReportUser } from "@renderer/composables/useReportUser";
import { me } from "@renderer/store/me.store";

const { t } = useTypedI18n();
const { openReportUser } = useReportUser();

const props = defineProps<{
    userId: string;
}>();

const user = await db.users.get(props.userId);

function reportUser() {
    if (!user) return;

    openReportUser(user);
}

async function kickUser() {
    try {
        await partyLogic.kickMember({ userId: props.userId });
    } catch (error) {
        alertRequestFailure(error, "party/kickMember");
    }
}

const showKickButton = computed(() => me.userId !== props.userId);
</script>

<style lang="scss" scoped>
.party-member {
    padding: var(--space-md);
    font-size: var(--font-size-24);
    outline: solid 1px var(--text-primary);
}
</style>
