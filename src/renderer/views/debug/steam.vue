<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<route lang="json5">
{ meta: { title: "Steam", order: 6 } }
</route>

<!-- One place to try each Steam feature as it is added, a section per feature. -->
<template>
    <div class="flex-col gap-lg">
        <section class="flex-col gap-sm">
            <h4>Status</h4>
            <template v-if="status">
                <div>SDK version: {{ status.sdkVersion ?? "unknown" }}</div>
                <template v-if="status.available">
                    <div>App ID: {{ status.appId }}</div>
                    <div>SteamID: {{ status.steamId }}</div>
                    <div>Persona name: {{ status.personaName }}</div>
                    <div v-if="'error' in status.cloud">Steam Cloud: could not read: {{ status.cloud.error }}</div>
                    <template v-else>
                        <div>Steam Cloud for the account: {{ status.cloud.account ? "on" : "off" }}</div>
                        <div>Steam Cloud for this game: {{ status.cloud.app ? "on" : "off" }}</div>
                    </template>
                </template>
                <div v-else>Unavailable: {{ status.reason }}</div>
            </template>
            <div v-else-if="statusError">Could not read status: {{ statusError }}</div>
            <div class="flex-row"><Button @click="refreshStatus">Refresh</Button></div>
        </section>

        <section class="flex-col gap-sm">
            <h4>Web API ticket</h4>
            <div class="flex-row"><Button :disabled="!status?.available" @click="checkTicket">Get Web API ticket</Button></div>
            <div v-if="ticket?.status === 'success'">
                Received: {{ ticket.data.length }} hex characters, starting {{ ticket.data.prefix }}
            </div>
            <div v-else-if="ticket">Failed: {{ ticket.details ?? ticket.reason }}</div>
        </section>
    </div>
</template>

<script lang="ts" setup>
import { onMounted, ref } from "vue";
import Button from "@renderer/components/controls/Button.vue";
import { steamApi } from "@renderer/api/steam";
import type { IpcResult } from "@shared/ipc-result";
import type { SteamStatus, SteamTicketCheck } from "@shared/steam";

const status = ref<SteamStatus>();
const statusError = ref<string>();
const ticket = ref<IpcResult<SteamTicketCheck>>();

async function refreshStatus() {
    try {
        status.value = await steamApi.getStatus();
        statusError.value = undefined;
    } catch (err) {
        status.value = undefined;
        statusError.value = err instanceof Error ? err.message : String(err);
    }
}

async function checkTicket() {
    ticket.value = undefined;
    ticket.value = await steamApi.checkWebApiTicket().catch(
        (err): IpcResult<SteamTicketCheck> => ({
            status: "failed",
            reason: "ipc_failed",
            details: err instanceof Error ? err.message : String(err),
        })
    );
}

onMounted(refreshStatus);
</script>
