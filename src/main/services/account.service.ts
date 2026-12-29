// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { getProfileConfigPath } from "@main/config/app";
import { FileStore } from "@main/json/file-store";
import { accountSchema } from "@main/json/model/account";
import { logger } from "@main/utils/logger";
import { safeStorage } from "electron";
import path from "path";
import type { Static } from "@sinclair/typebox";
import type { StoredIdentity } from "@main/model/user";

const log = logger("account-service");

// Opened once the profile is known.
let accountStore: FileStore<typeof accountSchema>;

export interface StoredTokens {
    token: string;
    refreshToken: string;
    expiresAt: number;
    scope: string;
    server: string;
}

async function init() {
    accountStore = new FileStore<typeof accountSchema>(path.join(getProfileConfigPath(), "account.json"), accountSchema);
    await accountStore.init();
}

// Whether the values on disk are encrypted is recorded alongside them, because
// safeStorage can stop being available between one run and the next.
async function readStoredValue(value: string, label: string): Promise<string> {
    if (!value) return "";

    const { encrypted } = accountStore.model;

    if (encrypted === false) return value;

    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
        log.error(`Cannot read stored ${label}, encryption is not available`);
        return "";
    }

    try {
        const { result } = await safeStorage.decryptStringAsync(Buffer.from(value, "base64"));
        return result;
    } catch (e) {
        // A file written before the flag existed may hold a plain value, from a
        // run where encryption wasn't available.
        if (encrypted === undefined) return value;

        log.error(`Failed to decrypt stored ${label}`, e);
        return "";
    }
}

// The server drops the old refresh token as soon as a renewal succeeds, so the
// pair is written in a single update. Half-applied state locks the user out.
async function saveTokens({ token, refreshToken, expiresAt, scope, server }: StoredTokens) {
    const encrypted = await safeStorage.isAsyncEncryptionAvailable();
    if (!encrypted) {
        log.warn("Encryption is not available, storing tokens in plain text");
    }

    const encode = async (value: string) => (encrypted ? (await safeStorage.encryptStringAsync(value)).toString("base64") : value);

    await accountStore.update({
        token: await encode(token),
        refreshToken: await encode(refreshToken),
        expiresAt,
        encrypted,
        scope,
        server,
    });
}

function getToken(): Promise<string> {
    return readStoredValue(accountStore.model.token, "token");
}

function getRefreshToken(): Promise<string> {
    return readStoredValue(accountStore.model.refreshToken, "refresh token");
}

function getExpiresAt(): number {
    return accountStore.model.expiresAt;
}

function getScope(): string | undefined {
    return accountStore.model.scope;
}

function getServer(): string | undefined {
    return accountStore.model.server;
}

async function saveIdentity(identity: StoredIdentity, server: string) {
    await accountStore.update({ identity, identityServer: server });
}

function getIdentity(): StoredIdentity | undefined {
    return accountStore.model.identity;
}

function getIdentityServer(): string | undefined {
    return accountStore.model.identityServer;
}

function isLinked(server: string): boolean {
    return accountStore.model.linkedServers?.includes(server) ?? false;
}

function wasLinkPromptShown(): boolean {
    return accountStore.model.linkPromptShown === true;
}

async function markLinked(server: string) {
    await accountStore.update({ linkedServers: [...new Set([...(accountStore.model.linkedServers ?? []), server])], linkPromptShown: true });
}

async function markLinkPromptShown() {
    await accountStore.update({ linkPromptShown: true });
}

// Signing out takes the identity with the credentials, so the next sign in
// doesn't start by showing whoever used the client last.
async function wipe() {
    await accountStore.update({
        token: "",
        refreshToken: "",
        expiresAt: 0,
        scope: undefined,
        server: undefined,
        identity: undefined,
        identityServer: undefined,
    });
}

export type Account = Static<typeof accountSchema>;
export const accountService = {
    init,
    saveTokens,
    getToken,
    getRefreshToken,
    getExpiresAt,
    getScope,
    getServer,
    saveIdentity,
    getIdentity,
    getIdentityServer,
    isLinked,
    wasLinkPromptShown,
    markLinked,
    markLinkPromptShown,
    wipe,
};
