// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import logoFullDefault from "@renderer/assets/images/BARLogoFull.png?url";
import logoMarkDefault from "@renderer/assets/images/logo.svg?url";
import { backgroundImages, introVideos } from "@renderer/assets/assetFiles";
import { randomFromArray } from "$/jaz-ts-utils/object";
import { infosStore } from "@renderer/store/infos.store";

// The install's branding where it has some, else the client's bundled look. See @shared/branding.
function logoFull(): string {
    return infosStore.branding?.logoFull ?? logoFullDefault;
}

function logoMark(): string {
    return infosStore.branding?.logoMark ?? logoMarkDefault;
}

function backgroundPool(): readonly string[] {
    const branded = infosStore.branding?.backgrounds ?? [];

    return branded.length ? branded : Object.values(backgroundImages);
}

// Every intro the install has, in order, or else one of the bundled ones.
function introSequence(): readonly string[] {
    const branded = infosStore.branding?.intro ?? [];
    if (branded.length) return branded;

    const bundled = randomFromArray(Object.values(introVideos));

    return bundled ? [bundled] : [];
}

export const brandingLogic = {
    logoFull,
    logoMark,
    backgroundPool,
    introSequence,
};
