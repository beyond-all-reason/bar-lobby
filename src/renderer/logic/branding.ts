// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import logoFullDefault from "@renderer/assets/images/BARLogoFull.png?url";
import logoMarkDefault from "@renderer/assets/images/logo.svg?url";
import { backgroundImages, introVideos } from "@renderer/assets/assetFiles";
import { randomFromArray } from "$/jaz-ts-utils/object";
import { computed, readonly, ref } from "vue";
import { infosStore } from "@renderer/store/infos.store";
import type { Branding as BrandingPack } from "@shared/branding";
import type { DeepReadonly } from "vue";

type Branding = DeepReadonly<BrandingPack>;
import { themeLogic } from "@renderer/logic/theme";

// The two modes the client runs in. Branded: the install's branding pack is used where it has something. Unbranded:
// the client's bundled look throughout, as an install with no pack has it. Components ask which mode they are in, or
// better, whether the pack provides the one thing they depend on, and may add, change or leave out what they draw.
// The code for both modes is public; only the pack's values and art are not.

/** A named thing a branding pack can provide. */
export type BrandedFeature = "theme" | "logo" | "backgrounds" | "intro" | "fonts" | "textures" | "planets" | "missions";

// On by default; a development switch turns it off to see the unbranded client with the pack still installed.
const brandedMode = ref(true);

function pack(): Branding | undefined {
    return infosStore.branding;
}

const provides: Record<BrandedFeature, (p: Branding) => boolean> = {
    theme: (p) => !!p.theme && Object.keys(p.theme).length > 0,
    logo: (p) => !!(p.logoFull || p.logoMark),
    backgrounds: (p) => p.backgrounds.length > 0,
    intro: (p) => p.intro.length > 0,
    fonts: (p) => p.fonts.length > 0,
    textures: (p) => p.textures.length > 0,
    planets: (p) => !!p.planets,
    missions: (p) => !!p.missions && Object.keys(p.missions).length > 0,
};

/** Whether the install has a branding pack at all, whatever the mode. */
const packInstalled = computed(() => {
    const p = pack();
    return !!p && (Object.keys(provides) as BrandedFeature[]).some((feature) => provides[feature](p));
});

/** Branded mode is on and the install has a pack. */
const isBranded = computed(() => brandedMode.value && packInstalled.value);

/** The pack provides this, and branded mode is on. */
function has(feature: BrandedFeature): boolean {
    const p = pack();
    return isBranded.value && !!p && provides[feature](p);
}

function setBrandedMode(on: boolean) {
    brandedMode.value = on;
    themeLogic.setEnabled(on && has("theme"));
}

// The install's branding in branded mode, else the client's bundled look. See @shared/branding.
function logoFull(): string {
    return (has("logo") && pack()?.logoFull) || logoFullDefault;
}

function logoMark(): string {
    return (has("logo") && pack()?.logoMark) || logoMarkDefault;
}

function backgroundPool(): readonly string[] {
    return has("backgrounds") ? pack()!.backgrounds : Object.values(backgroundImages);
}

// Every intro the install has, in order, or else one of the bundled ones.
function introSequence(): readonly string[] {
    if (has("intro")) return pack()!.intro;

    const bundled = randomFromArray(Object.values(introVideos));

    return bundled ? [bundled] : [];
}

// Fonts the install adds to the bundled ones.
function fonts(): readonly string[] {
    return has("fonts") ? pack()!.fonts : [];
}

// The file name of a bar:// URL without its extension: main encodes the whole path into the URL.
function stemOfUrl(url: string): string | undefined {
    let file: string;
    try {
        file = decodeURIComponent(url.replace(/^bar:\/\//, ""));
    } catch {
        return undefined;
    }
    const name = file.split(/[\\/]/).pop() ?? "";
    const dot = name.lastIndexOf(".");

    return dot > 0 ? name.slice(0, dot) : name;
}

// The pack's texture of this name (its file name without the extension), or nothing: a part that draws with one
// leaves those layers out without it.
function texture(name: string): string | undefined {
    return has("textures") ? pack()!.textures.find((url) => stemOfUrl(url) === name) : undefined;
}

// The base URL of the pack's planets folder, ending in a separator: the planet scene appends relative paths to it.
function planetsBase(): string | undefined {
    return has("planets") ? pack()!.planets : undefined;
}

// What the pack's missions folder gave for the missions' screens, by campaign id. See @shared/mission-presentation.
function missions(): Branding["missions"] {
    return has("missions") ? pack()!.missions : undefined;
}

export const brandingLogic = {
    isBranded: readonly(isBranded),
    packInstalled: readonly(packInstalled),
    brandedMode: readonly(brandedMode),
    has,
    setBrandedMode,
    toggleBrandedMode: () => setBrandedMode(!brandedMode.value),
    logoFull,
    logoMark,
    backgroundPool,
    introSequence,
    fonts,
    texture,
    planetsBase,
    missions,
};
