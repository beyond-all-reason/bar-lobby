// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { app } from "electron";
import fs from "fs";
import path from "path";
import { getAssetsPath } from "@main/config/app";
import { toBarUrl } from "@shared/bar-url";
import { BRANDING_DIR, BRANDING_FOLDERS, BRANDING_SLOTS, Branding, BrandingFiles, BrandingFolder, BrandingSlot, resolveBrandingFiles } from "@shared/branding";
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

let read: { brandingPath: string; files: BrandingFiles } | undefined;

function getBrandingFiles(): { brandingPath: string; files: BrandingFiles } {
    const brandingPath = getBrandingPath();
    if (read?.brandingPath !== brandingPath) {
        const folderNames = Object.fromEntries(folders.map((folder) => [folder, listNames(path.join(brandingPath, BRANDING_FOLDERS[folder].dir))])) as Record<BrandingFolder, string[]>;
        const { files, ignored } = resolveBrandingFiles(listNames(brandingPath), folderNames);
        const found = [...slots.filter((slot) => files[slot]), ...folders.filter((folder) => files[folder].length).map((folder) => `${files[folder].length} ${folder}`)];
        if (found.length) log.info(`Branding from ${brandingPath}: ${found.join(", ")}`);
        if (ignored.length) log.debug(`Ignored in ${brandingPath}: ${ignored.join(", ")}`);
        read = { brandingPath, files };
    }

    return read;
}

export function getBranding(): Branding {
    const { brandingPath, files } = getBrandingFiles();
    const url = (file: string) => toBarUrl(path.join(brandingPath, file));

    return {
        logoFull: files.logoFull && url(files.logoFull),
        logoMark: files.logoMark && url(files.logoMark),
        backgrounds: files.backgrounds.map(url),
        intro: files.intro.map(url),
    };
}

export function getBrandingWindowIcon(): string | undefined {
    const { brandingPath, files } = getBrandingFiles();

    return files.windowIcon ? path.join(brandingPath, files.windowIcon) : undefined;
}
