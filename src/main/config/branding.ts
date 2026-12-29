// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { app } from "electron";
import fs from "fs";
import path from "path";
import { getAssetsPath } from "@main/config/app";
import { toBarUrl } from "@shared/bar-url";
import { BRANDING_DIR, BRANDING_FOLDERS, BRANDING_SLOTS, Branding, BrandingFiles, BrandingFolder, BrandingSlot, PLANETS_DIR, resolveBrandingFiles } from "@shared/branding";
import { parseBrandingTheme } from "@shared/branding-theme";
import { countMissionPresentations, MISSIONS_DIR, type MissionPresentations } from "@shared/mission-presentation";
import { readMissionPresentations } from "@main/config/mission-presentation";
import { logger } from "@main/utils/logger";

const log = logger("branding.ts");

// As with BAR_CONTENT_PATH, the override only works from `npm start`.
export function getBrandingPath() {
    const override = app.isPackaged ? undefined : process.env.BAR_BRANDING_PATH;

    return path.resolve(override || path.join(getAssetsPath(), BRANDING_DIR));
}

function listNames(dir: string) {
    try {
        return fs.readdirSync(dir);
    } catch {
        return [];
    }
}

const slots = Object.keys(BRANDING_SLOTS) as BrandingSlot[];
const folders = Object.keys(BRANDING_FOLDERS) as BrandingFolder[];

type BrandingRead = { brandingPath: string; files: BrandingFiles; theme?: Record<string, string>; missions?: MissionPresentations };

let read: BrandingRead | undefined;

// The accepted tokens, or nothing when the file is missing, unusable or has none to give.
function readTheme(file: string): Record<string, string> | undefined {
    let text: string;
    try {
        text = fs.readFileSync(file, "utf8");
    } catch (error) {
        log.warn(`Could not read ${file}: ${error instanceof Error ? error.message : String(error)}`);
        return undefined;
    }
    const theme = parseBrandingTheme(text);
    if ("unusable" in theme) {
        log.warn(`Ignoring ${file}: ${theme.unusable}`);
        return undefined;
    }
    const accepted = Object.keys(theme.tokens).length;
    log.info(`Theme from ${file}: ${accepted} tokens accepted, ${theme.rejected.length} rejected`);
    for (const { name, reason } of theme.rejected) log.warn(`Theme token ${name} rejected: ${reason}`);

    return accepted ? theme.tokens : undefined;
}

function getBrandingFiles(): BrandingRead {
    const brandingPath = getBrandingPath();
    if (read?.brandingPath !== brandingPath) {
        const folderNames = Object.fromEntries(folders.map((folder) => [folder, listNames(path.join(brandingPath, BRANDING_FOLDERS[folder].dir))])) as Record<BrandingFolder, string[]>;
        const rootNames = listNames(brandingPath);
        // The planets tree is only looked into when it is there: its own reader fetches the rest as it needs it.
        const planetNames = rootNames.includes(PLANETS_DIR) ? listNames(path.join(brandingPath, PLANETS_DIR)) : [];
        const { files, ignored } = resolveBrandingFiles(rootNames, folderNames, planetNames);
        // Like the planets tree, the missions tree is only looked into when it is there.
        const missions = rootNames.includes(MISSIONS_DIR) ? readMissionPresentations(brandingPath, log) : undefined;
        const presented = countMissionPresentations(missions);
        const found = [
            ...slots.filter((slot) => files[slot]),
            ...folders.filter((folder) => files[folder].length).map((folder) => `${files[folder].length} ${folder}`),
            ...(files.planets ? ["planets"] : []),
            ...(presented ? [`${presented} mission ${presented === 1 ? "presentation" : "presentations"}`] : []),
        ];
        if (found.length) log.info(`Branding from ${brandingPath}: ${found.join(", ")}`);
        if (ignored.length) log.debug(`Ignored in ${brandingPath}: ${ignored.join(", ")}`);
        read = { brandingPath, files, theme: files.theme ? readTheme(path.join(brandingPath, files.theme)) : undefined, missions };
    }

    return read;
}

export function getBranding(): Branding {
    const { brandingPath, files, theme, missions } = getBrandingFiles();
    const url = (file: string) => toBarUrl(path.join(brandingPath, file));

    return {
        logoFull: files.logoFull && url(files.logoFull),
        logoMark: files.logoMark && url(files.logoMark),
        theme,
        backgrounds: files.backgrounds.map(url),
        intro: files.intro.map(url),
        fonts: files.fonts.map(url),
        textures: files.textures.map(url),
        // The folder with a trailing separator, so a relative path can be appended to the URL as it is.
        planets: files.planets && url(files.planets + path.sep),
        // Presentation material for missions' screens, already checked, its files already bar:// URLs.
        missions,
    };
}

export function getBrandingWindowIcon(): string | undefined {
    const { brandingPath, files } = getBrandingFiles();

    return files.windowIcon ? path.join(brandingPath, files.windowIcon) : undefined;
}
