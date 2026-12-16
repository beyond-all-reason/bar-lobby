// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { getProfileConfigPath, LOCAL_PROFILE_ID } from "@main/config/app";
import { FileStore } from "@main/json/file-store";
import { accountSchema } from "@main/json/model/account";
import { logger } from "@main/utils/logger";
import { safeStorage } from "electron";
import fs from "fs/promises";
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
    server: string;
}

const accountPath = (profileId?: string) => path.join(getProfileConfigPath(profileId), "account.json");

async function init() {
    accountStore = new FileStore<typeof accountSchema>(accountPath(), accountSchema);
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
async function saveTokens({ token, refreshToken, expiresAt, server }: StoredTokens) {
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

function getServer(): string | undefined {
    return accountStore.model.server;
}

async function saveIdentity(identity: StoredIdentity) {
    await accountStore.update({ identity });
}

function getIdentity(): StoredIdentity | undefined {
    return accountStore.model.identity;
}

function isLinked(): boolean {
    return accountStore.model.linked === true;
}

function wasLinkPromptShown(): boolean {
    return accountStore.model.linkPromptShown === true;
}

async function markLinked() {
    await accountStore.update({ linked: true, linkPromptShown: true });
}

async function markLinkPromptShown() {
    await accountStore.update({ linkPromptShown: true });
}

/**
 * Who the browser sign-in kept in the `local` profile belongs to, if one from this server is still stored. Read
 * straight from the file and never opened as a store: a Steam profile only looks at it, to offer linking it.
 */
async function readStandaloneIdentity(server: string): Promise<StoredIdentity | undefined> {
    try {
        const stored = JSON.parse(await fs.readFile(accountPath(LOCAL_PROFILE_ID), "utf8")) as Partial<Account>;
        return stored.refreshToken && stored.server === server && stored.identity?.userId ? stored.identity : undefined;
    } catch {
        return undefined;
    }
}

// Signing out takes the identity with the credentials, so the next sign in
// doesn't start by showing whoever used the client last.
async function wipe() {
    await accountStore.update({
        token: "",
        refreshToken: "",
        expiresAt: 0,
        server: undefined,
        identity: undefined,
    });
}

export type Account = Static<typeof accountSchema>;
export const accountService = {
    init,
    saveTokens,
    getToken,
    getRefreshToken,
    getExpiresAt,
    getServer,
    saveIdentity,
    getIdentity,
    isLinked,
    wasLinkPromptShown,
    markLinked,
    markLinkPromptShown,
    readStandaloneIdentity,
    wipe,
};
