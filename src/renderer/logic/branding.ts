// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import logoFullDefault from "@renderer/assets/images/BARLogoFull.png?url";
import logoMarkDefault from "@renderer/assets/images/logo.svg?url";
import { backgroundImages } from "@renderer/assets/assetFiles";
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

export const brandingLogic = {
    logoFull,
    logoMark,
    backgroundPool,
};
