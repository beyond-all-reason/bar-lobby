// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Spherical Voronoi cells: for each unit vector, the patch of the sphere nearer to it than to any other. Each cell
// starts as a square on the tangent plane at its point and is clipped by the bisector of every neighbour close
// enough to matter; neighbours are found through a grid of boxes, searched outwards ring by ring until nothing
// further can reach the cell. Needs enough points (fifty or more, spread out) that no cell is huge.

import type { Vec3 } from "../rig";
/** A cell's corners in order round its point, and for each corner the point across the wall to the next (-1 if none). */
export interface Cell {
    corners: Vec3[];
    across: number[];
}
// Half the side of the starting square on the tangent plane.
const START = 4;
export function cellsRound(points: Vec3[]): Cell[] {
    const side = Math.max(1, Math.min(64, Math.floor(Math.sqrt(points.length / (4 * Math.PI)))));
    const width = 2 / side;
    const boxAt = (x: number) => Math.min(side - 1, Math.floor((x + 1) / width));
    const boxes: number[][] = Array.from({ length: side * side * side }, () => []);
    points.forEach((point, i) => boxes[(boxAt(point[0]) * side + boxAt(point[1])) * side + boxAt(point[2])].push(i));
    return points.map((a, i) => {
        const u: Vec3 = Math.abs(a[1]) < 0.9 ? [a[2], 0, -a[0]] : [0, -a[2], a[1]];
        const size = Math.hypot(...u);
        u[0] /= size;
        u[1] /= size;
        u[2] /= size;
        const v: Vec3 = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
        let p = [-START, START, START, -START];
        let q = [-START, -START, START, START];
        let across = [-1, -1, -1, -1];
        let reach = 2 * START * START;
        const cut = (j: number) => {
            const b = points[j];
            const c = 1 - (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
            const nx = -(u[0] * b[0] + u[1] * b[1] + u[2] * b[2]);
            const ny = -(v[0] * b[0] + v[1] * b[1] + v[2] * b[2]);
            if (c < 1e-12 || c * c >= reach * (nx * nx + ny * ny)) return;
            const [np, nq, nacross]: [number[], number[], number[]] = [[], [], []];
            reach = 0;
            for (let k = 0; k < p.length; k++) {
                const next = (k + 1) % p.length;
                const here = c + nx * p[k] + ny * q[k];
                const there = c + nx * p[next] + ny * q[next];
                if (here >= 0) {
                    np.push(p[k]);
                    nq.push(q[k]);
                    nacross.push(across[k]);
                    reach = Math.max(reach, p[k] * p[k] + q[k] * q[k]);
                }
                if (here >= 0 !== there >= 0) {
                    const f = here / (here - there);
                    const [cp, cq] = [p[k] + (p[next] - p[k]) * f, q[k] + (q[next] - q[k]) * f];
                    np.push(cp);
                    nq.push(cq);
                    nacross.push(here >= 0 ? j : across[k]);
                    reach = Math.max(reach, cp * cp + cq * cq);
                }
            }
            [p, q, across] = [np, nq, nacross];
        };
        const [bx, by, bz] = [boxAt(a[0]), boxAt(a[1]), boxAt(a[2])];
        for (let ring = 0; ring < side; ring++) {
            const clear = ((ring - 1) * width) / 2;
            if (clear > 0 && clear * clear >= reach) break;
            for (let x = Math.max(0, bx - ring); x <= Math.min(side - 1, bx + ring); x++) {
                for (let y = Math.max(0, by - ring); y <= Math.min(side - 1, by + ring); y++) {
                    for (let z = Math.max(0, bz - ring); z <= Math.min(side - 1, bz + ring); z++) {
                        if (Math.max(Math.abs(x - bx), Math.abs(y - by), Math.abs(z - bz)) !== ring) continue;
                        for (const j of boxes[(x * side + y) * side + z]) if (j !== i) cut(j);
                    }
                }
            }
        }
        const corners = p.map((_, k): Vec3 => {
            const x = a[0] + p[k] * u[0] + q[k] * v[0];
            const y = a[1] + p[k] * u[1] + q[k] * v[1];
            const z = a[2] + p[k] * u[2] + q[k] * v[2];
            const length = Math.hypot(x, y, z);
            return [x / length, y / length, z / length];
        });
        return { corners, across };
    });
}
