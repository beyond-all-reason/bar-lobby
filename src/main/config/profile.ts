// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "node:fs/promises";
import path from "node:path";
import { type Static, Type } from "@sinclair/typebox";
import { CONFIG_PATH, getProfileConfigPath, getSyncedPath, LOCAL_PROFILE_ID, setProfileId } from "@main/config/app";
import { FileStore } from "@main/json/file-store";
import { profileSettingsSchema } from "@main/json/model/settings";
import { pickSynced, seedSyncedSettings, syncedSettingsPath } from "@main/json/synced-settings";
import { logger } from "@main/utils/logger";

const log = logger("profile.ts");

const profilesSchema = Type.Object({
    // Used when Steam can't say who is playing, such as when it isn't running.
    lastSteamProfile: Type.Optional(Type.String()),
    // Only the first Steam profile on an install starts as a copy of the local one.
    localAdoptedBy: Type.Optional(Type.String()),
});

// Also what makes an id safe as a folder name.
const isSteamId = (id: string | undefined): id is string => id !== undefined && /^\d+$/.test(id);

export function chooseProfile({ steamEdition, steamId, lastSteamProfile }: { steamEdition: boolean; steamId?: string; lastSteamProfile?: string }): string {
    if (!steamEdition) {
        return LOCAL_PROFILE_ID;
    }
    if (isSteamId(steamId)) {
        return steamId;
    }

    return isSteamId(lastSteamProfile) ? lastSteamProfile : LOCAL_PROFILE_ID;
}

const isMissing = (err: unknown) => (err as NodeJS.ErrnoException).code === "ENOENT";

// Undefined when there is no such file. One that can't be opened may be in use, so that is left to the next run.
async function readJson(file: string): Promise<Record<string, unknown> | undefined> {
    let text: string;
    try {
        text = await fs.readFile(file, "utf-8");
    } catch (err) {
        if (isMissing(err)) {
            return undefined;
        }
        throw err;
    }
    try {
        const value = JSON.parse(text);

        return typeof value === "object" && value !== null ? value : {};
    } catch (err) {
        log.warn(`Not copying ${file}, which isn't valid: ${err instanceof Error ? err.message : String(err)}`);

        return {};
    }
}

const existed = (err: unknown) => (err as NodeJS.ErrnoException).code === "EEXIST";

async function filesIn(dir: string): Promise<string[]> {
    try {
        const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });

        return entries.filter((entry) => entry.isFile()).map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)));
    } catch (err) {
        if (isMissing(err)) {
            return [];
        }
        throw err;
    }
}

// A suspended mission's files share their item's name in the progress folder. Beside progress or a suspended
// mission that Steam Cloud put there, the local one is of another playthrough.
function isMissionOfOtherProgress(file: string, alreadyThere: Set<string>): boolean {
    const { dir, name } = path.parse(file);

    return dir === "missions" && ["singleplayer", "missions"].some((folder) => alreadyThere.has(path.join(folder, `${name}.json`)));
}

/**
 * Copies the local profile's preferences, custom lobby filters and synced files into a Steam profile. Never the
 * stored login, which belongs to the standalone edition. Anything the profile already has is kept, as Steam Cloud
 * may have put it there, and a suspended mission is only copied with the progress it belongs to. A copy that
 * fails takes back what it made, so that the next one isn't held up by it. Says whether the local profile had
 * anything to copy.
 */
export async function adoptLocalProfile(profileId: string): Promise<boolean> {
    const created: string[] = [];
    try {
        return await copyLocalProfile(profileId, created);
    } catch (err) {
        await Promise.allSettled(created.map((file) => fs.rm(file, { force: true })));
        throw err;
    }
}

async function copyLocalProfile(profileId: string, created: string[]): Promise<boolean> {
    let found = false;
    const target = getProfileConfigPath(profileId);

    // Says whether there was a file to copy.
    const copy = async (from: string, to: string) => {
        await fs.mkdir(path.dirname(to), { recursive: true });
        try {
            await fs.copyFile(from, to, fs.constants.COPYFILE_EXCL);
            created.push(to);
        } catch (err) {
            if (isMissing(err)) {
                return false;
            }
            if (!existed(err)) {
                throw err;
            }
        }

        return true;
    };

    const settingsFile = path.join(target, "settings.json");
    if (!(await fs.stat(settingsFile).catch(() => undefined))) {
        const local = await readJson(path.join(CONFIG_PATH, "settings.json"));
        found ||= local !== undefined;
        created.push(settingsFile);
        const preferences = Object.fromEntries(Object.entries(local ?? {}).filter(([key]) => Object.hasOwn(profileSettingsSchema.properties, key)));
        await new FileStore<typeof profileSettingsSchema>(settingsFile, profileSettingsSchema, preferences as Static<typeof profileSettingsSchema>).init();

        const syncedFile = syncedSettingsPath(profileId);
        if (await seedSyncedSettings(syncedFile, pickSynced(local ?? {}))) {
            created.push(syncedFile);
        }
    }

    found = (await copy(path.join(CONFIG_PATH, "custom-lobbies.json"), path.join(target, "custom-lobbies.json"))) || found;

    const synced = getSyncedPath(LOCAL_PROFILE_ID);
    const localFiles = await filesIn(synced);
    found ||= localFiles.length > 0;
    // Listed before anything is copied, so it holds only what the profile had already.
    const alreadyThere = new Set(await filesIn(getSyncedPath(profileId)));
    for (const file of localFiles) {
        if (isMissionOfOtherProgress(file, alreadyThere)) {
            log.info(`Not copying the suspended mission file ${file}: the ${profileId} profile already has progress or a suspended mission for its item`);
            continue;
        }
        await copy(path.join(synced, file), path.join(getSyncedPath(profileId), file));
    }

    return found;
}

/**
 * Fixes the profile for the life of the process, so before anything reads a profile's files. A Steam
 * profile's first run copies the local profile, if no other Steam profile has. When that fails, this run uses the
 * local profile itself: the Steam one would fill up with defaults, which the next try would then keep. So does a
 * profiles.json that can't be opened, since without it there is no telling whether the copy is still to do.
 */
export async function initProfile({ steamEdition, steamId }: { steamEdition: boolean; steamId?: string }): Promise<string> {
    let store: FileStore<typeof profilesSchema>;
    try {
        store = await new FileStore<typeof profilesSchema>(path.join(CONFIG_PATH, "profiles.json"), profilesSchema).init();
    } catch (err) {
        log.error(`Could not open profiles.json; using the ${LOCAL_PROFILE_ID} profile and trying again next run`, err);
        setProfileId(LOCAL_PROFILE_ID);

        return LOCAL_PROFILE_ID;
    }
    const profileId = chooseProfile({ steamEdition, steamId, lastSteamProfile: store.model.lastSteamProfile });
    if (profileId === steamId && store.model.localAdoptedBy === undefined) {
        try {
            const copied = await adoptLocalProfile(profileId);
            await store.update({ localAdoptedBy: profileId });
            log.info(
                copied
                    ? `Copied the ${LOCAL_PROFILE_ID} profile into the ${profileId} profile`
                    : `The ${LOCAL_PROFILE_ID} profile has nothing to copy into the ${profileId} profile, which starts from the defaults`
            );
        } catch (err) {
            log.error(`Could not copy the ${LOCAL_PROFILE_ID} profile into the ${profileId} profile; using the ${LOCAL_PROFILE_ID} profile and trying again next run`, err);
            setProfileId(LOCAL_PROFILE_ID);

            return LOCAL_PROFILE_ID;
        }
    }
    setProfileId(profileId);
    log.info(`Using the ${profileId} profile`);
    // Not before the copy: without Steam, the next run would start this profile from the defaults.
    if (profileId === steamId && store.model.lastSteamProfile !== profileId) {
        try {
            await store.update({ lastSteamProfile: profileId });
        } catch (err) {
            log.warn(`Could not record ${profileId} as the last Steam profile`, err);
        }
    }

    return profileId;
}
