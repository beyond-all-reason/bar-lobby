// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Types for the parts of effects.js that ../planet.ts uses.

import type * as THREE from "three";

type Config = Record<string, unknown>;
type Shaders = Record<string, string>;
type Shell = THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;

export declare const PLANET_EFFECTS: {
    createAtmosphere(parent: THREE.Object3D, config: Config, shaders: Shaders, quality: { segments: number }): Shell;
    createGlow(scene: unknown, config: Config, shaders: Shaders): Shell;
    createEmissiveShell(config: Config, shaders: Shaders, emissiveMap: THREE.Texture | null): Shell;
    modifyPlanetShader(
        shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string },
        config: Config,
        shaders: Shaders,
        cloudMap: THREE.Texture | null,
        displacementMap: THREE.Texture | null,
        quality: { shadows: boolean },
    ): Record<string, THREE.IUniform>;
};
