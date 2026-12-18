// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Seeded smooth noise in -1..1, the same every run, for camera shake.

function hash(n: number, seed: number): number {
    let h = (Math.imul(n | 0, 374761393) + Math.imul(seed | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
}
function value(x: number, seed: number): number {
    const i = Math.floor(x);
    const f = x - i;
    const s = f * f * (3 - 2 * f);
    return (hash(i, seed) * (1 - s) + hash(i + 1, seed) * s) * 2 - 1;
}
/** Two octaves of value noise. */
export function noise(x: number, seed = 0): number {
    return (value(x, seed) + 0.5 * value(x * 2.03 + 17.1, seed + 101)) / 1.5;
}
