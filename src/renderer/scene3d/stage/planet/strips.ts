// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A texture that reaches the graphics card a strip at a time. Sending an 8192-wide picture in one piece stops the
// frames for 60 to 110 ms; cut into strips and sent a few a frame, it does not. A planet's own maps and a region
// patch's maps are both made this way; uploadMaps() in planet.ts does the sending.

import * as THREE from "three";
import type { Decoded, Strip } from "./decode";

/**
 * Ask the decoder for strips of about this many pixels each. One takes about a millisecond to send: small enough that
 * one goes inside a frame of a 240 Hz display without that frame being late. Strips four times this size took 3 to
 * 7 ms each, and every frame they were sent in was one or two refreshes late.
 */
export const STRIP_PIXELS = 1 << 19;

/**
 * A texture the size of a decoded picture, with room on the graphics card but nothing in it until its strips are
 * sent. It holds the strips until then; whoever lets go of it first calls closeStrips().
 */
export function stripTexture(decoded: Decoded, look: { colorSpace: THREE.ColorSpace; wrapS: THREE.Wrapping; anisotropy: number }): THREE.Texture {
    const texture = new THREE.DataTexture(null, decoded.width, decoded.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    // Room is made for it and its mipmaps; its data comes later.
    texture.source.dataReady = false;
    texture.userData.strips = decoded.strips;
    texture.flipY = false;
    texture.premultiplyAlpha = false;
    texture.colorSpace = look.colorSpace;
    texture.wrapS = look.wrapS;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    // Mipmapped with anisotropy: these are also seen small and at shallow angles, where an unfiltered map sparkles.
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = look.anisotropy;
    texture.needsUpdate = true;
    return texture;
}

/** The strips of a texture still waiting to be sent, if it has any. */
export function stripsOf(texture: THREE.Texture): Strip[] | undefined {
    return texture.userData.strips as Strip[] | undefined;
}

/** Close the pictures of strips that were never sent. Each holds its memory until closed. */
export function closeStrips(texture: THREE.Texture): void {
    for (const strip of stripsOf(texture) ?? []) strip.bitmap.close();
    delete texture.userData.strips;
}
