// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

/**
 * An install can replace parts of the client's own look with files in `<assets>/branding`. Whatever
 * assembles the install's content puts them there, as the Steam bundling does; anything not there keeps
 * the bundled default, so a client without the folder looks as it always has.
 *
 * Each slot is one file named for the slot, with the first of its extensions that is present winning.
 * Backgrounds are every image in `backgrounds/`, which replace the bundled set when there is at least one.
 */
export const BRANDING_DIR = "branding";

export const BRANDING_SLOTS = {
    logoFull: { file: "logo-full", extensions: [".svg", ".webp", ".png"] },
    logoMark: { file: "logo-mark", extensions: [".svg", ".webp", ".png"] },
    windowIcon: { file: "window-icon", extensions: [".png"] },
} as const;

export const BRANDING_BACKGROUNDS_DIR = "backgrounds";
export const BRANDING_BACKGROUND_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;

export type BrandingSlot = keyof typeof BRANDING_SLOTS;

// File paths, relative to the branding folder.
export type BrandingFiles = { [slot in BrandingSlot]?: string } & { backgrounds: string[] };

// Main serves the images to the renderer as bar:// URLs; the window icon is only used by main.
export type Branding = {
    logoFull?: string;
    logoMark?: string;
    backgrounds: string[];
};

function extensionOf(name: string) {
    const dot = name.lastIndexOf(".");

    return dot > 0 ? name.slice(dot).toLowerCase() : "";
}

function stemOf(name: string) {
    const dot = name.lastIndexOf(".");

    return dot > 0 ? name.slice(0, dot) : name;
}

/**
 * Picks the file for each slot from the names in the branding folder and in its backgrounds/ folder.
 * Names that fit no slot are returned as ignored, so the caller can say so.
 */
export function resolveBrandingFiles(rootNames: readonly string[], backgroundNames: readonly string[]): { files: BrandingFiles; ignored: string[] } {
    const files: BrandingFiles = { backgrounds: [] };
    const used = new Set<string>();
    for (const [slot, { file, extensions }] of Object.entries(BRANDING_SLOTS) as [BrandingSlot, (typeof BRANDING_SLOTS)[BrandingSlot]][]) {
        const name = extensions.map((extension) => rootNames.find((name) => stemOf(name) === file && extensionOf(name) === extension)).find((name) => name !== undefined);
        if (name) {
            files[slot] = name;
            used.add(name);
        }
    }
    const backgroundExtensions: readonly string[] = BRANDING_BACKGROUND_EXTENSIONS;
    files.backgrounds = [...backgroundNames]
        .filter((name) => backgroundExtensions.includes(extensionOf(name)))
        .sort()
        .map((name) => `${BRANDING_BACKGROUNDS_DIR}/${name}`);
    const ignored = [
        ...rootNames.filter((name) => !used.has(name) && name !== BRANDING_BACKGROUNDS_DIR),
        ...backgroundNames.filter((name) => !backgroundExtensions.includes(extensionOf(name))).map((name) => `${BRANDING_BACKGROUNDS_DIR}/${name}`),
    ];

    return { files, ignored };
}
