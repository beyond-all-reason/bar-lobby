// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A Steam profile's lobby preferences, in the folder Steam Cloud syncs. Unlike a FileStore, a file that can't be
// used is left alone, never reset, since Cloud would spread the reset to the player's other computers.

import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type Static, Type } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import { getSyncedSettingsPath } from "@main/config/app";
import { syncedSettingsSchema } from "@main/json/model/settings";
import { compileVersioned, readVersionedJson } from "@main/json/versioned-json";
import { writeFileAtomic } from "@main/utils/atomic-write";
import { queued } from "@main/utils/file-queue";
import { logger } from "@main/utils/logger";

const log = logger("synced-settings.ts");

const FORMAT_VERSION = 1;

export type SyncedSettings = Static<typeof syncedSettingsSchema>;

// Only what differs from the defaults is kept. Extra properties are allowed and kept on rewrite, so what a newer
// client adds survives an older one.
const SyncedSettingsFile = Type.Object({
    formatVersion: Type.Integer({ minimum: 1 }),
    values: Type.Partial(syncedSettingsSchema),
});
type SyncedSettingsFile = Static<typeof SyncedSettingsFile>;

const validateFile = compileVersioned<SyncedSettingsFile>(SyncedSettingsFile);

// Favorites are set, so the renderer doesn't fill a new profile's from the map database, which are the local profile's.
const defaults = (): SyncedSettings => ({ ...Value.Create(syncedSettingsSchema), favoriteMaps: [] });

const keys = Object.keys(syncedSettingsSchema.properties) as (keyof SyncedSettings)[];

export const syncedSettingsPath = (profileId: string) => path.join(getSyncedSettingsPath(profileId), "lobby.json");

export const isSyncedKey = (key: string) => Object.hasOwn(syncedSettingsSchema.properties, key);

// The synced settings among those of an older or standalone file. One that isn't valid is left out.
export function pickSynced(settings: Record<string, unknown>): Partial<SyncedSettings> {
    return Object.fromEntries(keys.filter((key) => Object.hasOwn(settings, key) && Value.Check(syncedSettingsSchema.properties[key], settings[key])).map((key) => [key, settings[key]]));
}

const read = (filePath: string) => readVersionedJson(filePath, validateFile, FORMAT_VERSION);

/**
 * Writes these settings over the ones in the file, which doesn't come to exist just to hold defaults: a new
 * computer's would conflict with the one in Cloud. Says why when the file can't be used and so was left alone.
 */
function write(filePath: string, settings: SyncedSettings): Promise<{ problem?: string }> {
    return queued(filePath, async () => {
        const current = await read(filePath);
        if ("problem" in current) {
            return { problem: current.problem };
        }
        const file = "value" in current ? current.value : { formatVersion: FORMAT_VERSION, values: {} };
        const unset = defaults();
        const unknown = Object.entries(file.values).filter(([key]) => !isSyncedKey(key));
        const changed = keys.filter((key) => settings[key] !== undefined && !isDeepStrictEqual(settings[key], unset[key])).map((key) => [key, settings[key]]);
        const next = { ...file, values: Object.fromEntries([...changed, ...unknown]) };
        if (isDeepStrictEqual(next, file)) {
            return {};
        }
        if (!validateFile(next)) {
            return { problem: "The new settings aren't valid" };
        }
        await writeFileAtomic(filePath, JSON.stringify(next, null, 4));

        return {};
    });
}

/**
 * Starts a profile's file from settings kept elsewhere, unless it has one: that came from Cloud, or is newer. Says
 * whether it made a file, which it doesn't when they are all defaults.
 */
export async function seedSyncedSettings(filePath: string, settings: Partial<SyncedSettings>): Promise<boolean> {
    if (!("missing" in (await read(filePath)))) {
        return false;
    }
    await write(filePath, { ...defaults(), ...settings });

    return "value" in (await read(filePath));
}

export class SyncedSettingsStore {
    readonly model: SyncedSettings = defaults();
    private readonly filePath: string;
    private lastProblem: string | undefined;

    constructor(filePath: string) {
        this.filePath = filePath;
    }

    // Says whether the file can be used. Until it can, the settings start from the defaults and changes last for the session.
    async init(): Promise<boolean> {
        const current = await read(this.filePath);
        if ("value" in current) {
            Object.assign(this.model, pickSynced(current.value.values));
        }
        this.report("problem" in current ? current.problem : undefined);

        return !("problem" in current);
    }

    async update(data: Partial<SyncedSettings>): Promise<void> {
        Object.assign(this.model, data);
        this.report((await write(this.filePath, this.model)).problem);
    }

    // Once per problem: the renderer saves on every change, such as each step of a volume slider.
    private report(problem: string | undefined) {
        if (problem !== undefined && problem !== this.lastProblem) {
            log.error(`Leaving ${this.filePath} alone, so changes to the preferences in it only last until the client closes: ${problem}`);
        }
        this.lastProblem = problem;
    }
}
