// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

/**
 * An install can replace parts of the client's own look with files in `<assets>/branding`. Whatever
 * assembles the install's content puts them there, as the Steam bundling does; anything not there keeps
 * the bundled default, so a client without the folder looks as it always has.
 *
 * Each slot is one file named for the slot, with the first of its extensions that is present winning.
 * Each folder is a list of files, in name order with numbers compared as numbers, that replaces the
 * bundled set when it has at least one.
 *
 * The planets folder is different: it is a whole tree (data files and a folder of textures per planet), served as
 * one base URL that the planet scene reads relative paths under. It counts only when it holds its world file.
 *
 * The missions folder is a tree too: presentation material for each mission's screens, read and checked by main
 * and handed over as data. See @shared/mission-presentation.
 */
import { MISSIONS_DIR, type MissionPresentations } from "./mission-presentation";

export const BRANDING_DIR = "branding";

export const BRANDING_SLOTS = {
    logoFull: { file: "logo-full", extensions: [".svg", ".webp", ".png"] },
    logoMark: { file: "logo-mark", extensions: [".svg", ".webp", ".png"] },
    windowIcon: { file: "window-icon", extensions: [".png"] },
    // Values that replace the client's design tokens. See @shared/branding-theme.
    theme: { file: "theme", extensions: [".json"] },
} as const;

export const BRANDING_FOLDERS = {
    // The pool the app background is picked from at random.
    backgrounds: { dir: "backgrounds", extensions: [".jpg", ".jpeg", ".png", ".webp"] },
    // Played one after another at startup, such as publisher, studio and then game intro.
    intro: { dir: "intro", extensions: [".mp4", ".webm"] },
    // Extra fonts, named Family-weight-style like the bundled ones; the family may contain spaces.
    fonts: { dir: "fonts", extensions: [".woff2", ".ttf", ".otf"] },
    // Art the kit's parts draw with, each asked for by its file name without the extension.
    textures: { dir: "textures", extensions: [".png", ".webp", ".jpg", ".jpeg"] },
} as const;

// The planet scene's tree, and the file that must be in it for the tree to count.
export const PLANETS_DIR = "planets";
export const PLANETS_WORLD = "world.json";

export type BrandingSlot = keyof typeof BRANDING_SLOTS;
export type BrandingFolder = keyof typeof BRANDING_FOLDERS;

// File paths, relative to the branding folder.
export type BrandingFiles = { [slot in BrandingSlot]?: string } & { [folder in BrandingFolder]: string[] } & { planets?: string };

// Main serves the files to the renderer as bar:// URLs and the theme as its accepted tokens; the window
// icon is only used by main. `planets` is the bar:// URL of the planets folder, ending in a separator, that
// the planet scene appends relative paths to. `missions` is what the missions folder gave, already checked.
export type Branding = { logoFull?: string; logoMark?: string; theme?: Record<string, string>; planets?: string; missions?: MissionPresentations } & {
    [folder in BrandingFolder]: string[];
};

function extensionOf(name: string) {
    const dot = name.lastIndexOf(".");

    return dot > 0 ? name.slice(dot).toLowerCase() : "";
}

function stemOf(name: string) {
    const dot = name.lastIndexOf(".");

    return dot > 0 ? name.slice(0, dot) : name;
}

const byName = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/**
 * Picks the files for each slot and folder from the names in the branding folder and in each of its
 * folders. Names that fit nothing are returned as ignored, so the caller can say so. `planetNames` are the
 * names directly inside the planets folder, when there is one; it is taken when its world file is there.
 */
export function resolveBrandingFiles(
    rootNames: readonly string[],
    folderNames: { readonly [folder in BrandingFolder]: readonly string[] },
    planetNames: readonly string[] = []
): { files: BrandingFiles; ignored: string[] } {
    const files = { backgrounds: [], intro: [], fonts: [], textures: [] } as BrandingFiles;
    // The missions folder is read by its own reader.
    const used = new Set<string>([...Object.values(BRANDING_FOLDERS).map(({ dir }) => dir), MISSIONS_DIR]);
    // A planets folder without its world file is reported as ignored, like any other name that fits nothing.
    if (rootNames.includes(PLANETS_DIR) && planetNames.includes(PLANETS_WORLD)) {
        files.planets = PLANETS_DIR;
        used.add(PLANETS_DIR);
    }
    for (const [slot, { file, extensions }] of Object.entries(BRANDING_SLOTS) as [BrandingSlot, (typeof BRANDING_SLOTS)[BrandingSlot]][]) {
        const name = extensions.map((extension) => rootNames.find((name) => stemOf(name) === file && extensionOf(name) === extension)).find((name) => name !== undefined);
        if (name) {
            files[slot] = name;
            used.add(name);
        }
    }
    const ignored = rootNames.filter((name) => !used.has(name));
    for (const [folder, { dir, extensions }] of Object.entries(BRANDING_FOLDERS) as [BrandingFolder, (typeof BRANDING_FOLDERS)[BrandingFolder]][]) {
        const accepted: readonly string[] = extensions;
        const names = [...folderNames[folder]].sort(byName);
        files[folder] = names.filter((name) => accepted.includes(extensionOf(name))).map((name) => `${dir}/${name}`);
        ignored.push(...names.filter((name) => !accepted.includes(extensionOf(name))).map((name) => `${dir}/${name}`));
    }

    return { files, ignored };
}
