// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Types for the parts of config.js that ../planet.ts uses.

export declare const DEFAULT_CONFIG: Readonly<Record<string, number | boolean>>;
export declare const PLANET_RADIUS: number;
export declare const BLACKOUT_MAX_RADIUS: number;
export declare function blackoutRadius(config: Record<string, unknown>): number;
export declare function createShaders(config: Record<string, unknown>): Record<string, string>;
