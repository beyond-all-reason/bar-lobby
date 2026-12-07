// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { app } from "electron";
import fs from "fs";
import path from "path";
import { getAssetsPath } from "@main/config/app";
import { toBarUrl } from "@shared/bar-url";
import { BRANDING_BACKGROUNDS_DIR, BRANDING_DIR, Branding, BrandingFiles, resolveBrandingFiles } from "@shared/branding";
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

let read: { brandingPath: string; files: BrandingFiles } | undefined;

function getBrandingFiles(): { brandingPath: string; files: BrandingFiles } {
    const brandingPath = getBrandingPath();
    if (read?.brandingPath !== brandingPath) {
        const { files, ignored } = resolveBrandingFiles(listNames(brandingPath), listNames(path.join(brandingPath, BRANDING_BACKGROUNDS_DIR)));
        const found = [
            ...(Object.keys(files) as (keyof BrandingFiles)[]).filter((slot) => slot !== "backgrounds" && files[slot]),
            ...(files.backgrounds.length ? [`${files.backgrounds.length} backgrounds`] : []),
        ];
        if (found.length) log.info(`Branding from ${brandingPath}: ${found.join(", ")}`);
        if (ignored.length) log.debug(`Ignored in ${brandingPath}: ${ignored.join(", ")}`);
        read = { brandingPath, files };
    }

    return read;
}

export function getBranding(): Branding {
    const { brandingPath, files } = getBrandingFiles();
    const url = (file: string | undefined) => (file ? toBarUrl(path.join(brandingPath, file)) : undefined);

    return { logoFull: url(files.logoFull), logoMark: url(files.logoMark), backgrounds: files.backgrounds.map((file) => toBarUrl(path.join(brandingPath, file))) };
}

export function getBrandingWindowIcon(): string | undefined {
    const { brandingPath, files } = getBrandingFiles();

    return files.windowIcon ? path.join(brandingPath, files.windowIcon) : undefined;
}
