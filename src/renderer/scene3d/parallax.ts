// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A very small parallax for the scene at rest: the camera is moved a little towards the pointer, so near ground
// slides against the horizon and the picture is not quite still. It is added to the camera the director gives, as
// the frame is drawn; the director knows nothing of it, so moves are planned from the shot itself.
//
// The camera and what it looks at are moved together. Moved alone, the camera would turn to keep its aim, and the
// stars would swing with it.

import type { CameraState, Vec3 } from "@renderer/scene3d/rig";
import { add, cross, norm, scale, sub } from "@renderer/scene3d/rig/vec";

/** How far the camera moves with the pointer at the window's edge, as a share of the planet's radius. */
export const PARALLAX_STRENGTH = 0.0011;

/** The shots that have it. */
export const PARALLAX_SHOTS: ReadonlySet<string> = new Set(["landing"]);

/** How quickly it follows the pointer, and how quickly it lets go when a move starts, per second. Lower is softer. */
const FOLLOW = 2.2;
const LET_GO = 5;

/** Closer to its goal and slower than this, as shares of the whole shift, it is still to the eye. */
const STILL = 0.01;

const RAD = Math.PI / 180;

export class Parallax {
    /** Where the shift is, right and up, each -1 to 1, and how fast it is changing. */
    private at: [number, number] = [0, 0];
    private speed: [number, number] = [0, 0];
    private pointer: [number, number] = [0, 0];
    private on = false;

    /** The pointer's place in the window: right and up from the middle, -1 to 1 at the edges. */
    point(right: number, up: number): void {
        const within = (n: number) => Math.min(1, Math.max(-1, n));
        this.pointer = [within(right), within(up)];
    }

    /** Whether it follows the pointer from here on. Off, it eases back to the shot as it is. */
    follow(on: boolean): void {
        this.on = on;
    }

    /** Whether it still has some way to go that can be seen. */
    get busy(): boolean {
        return this.at.some((at, i) => Math.abs(this.goal(i) - at) > STILL || Math.abs(this.speed[i]) > STILL);
    }

    /** Go on by some seconds: a spring that never overshoots a still pointer, worked out exactly so any frame rate gives the same path. */
    step(seconds: number): void {
        const rate = this.on ? FOLLOW : LET_GO;
        const left = Math.exp(-rate * seconds);
        for (let i = 0; i < 2; i++) {
            const goal = this.goal(i);
            const off = this.at[i] - goal;
            const push = (this.speed[i] + rate * off) * seconds;
            this.at[i] = goal + (off + push) * left;
            this.speed[i] = (this.speed[i] - rate * push) * left;
        }
    }

    /** The camera moved by the shift, at most `reach` each way, across the picture as it is rolled. */
    shift(camera: CameraState, reach: number): CameraState {
        const [right, up] = this.at;
        if (reach === 0 || (right === 0 && up === 0)) return camera;
        const ahead = norm(sub(camera.target, camera.pos));
        const level = norm(cross(ahead, [0, 1, 0]));
        const over = cross(level, ahead);
        const roll = (camera.roll + camera.lean) * RAD;
        const [c, s] = [Math.cos(roll), Math.sin(roll)];
        const by: Vec3 = scale(add(scale(level, right * c - up * s), scale(over, right * s + up * c)), reach);
        return { ...camera, pos: add(camera.pos, by), target: add(camera.target, by) };
    }

    private goal(axis: number): number {
        return this.on ? this.pointer[axis] : 0;
    }
}
