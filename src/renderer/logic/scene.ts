// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The scene: where the background is. Callers say a placement and read back where the scene is and whether it has
// arrived; they never touch the background themselves. It is drawn one of two ways, and callers cannot tell which:
//   - By a driver, when one is registered and usable (see scene-driver.ts), with a camera of its own: a cut places
//     it, any other request plays a planned move, and the report follows the camera's real state.
//     A move is played by the frames the window draws, and a hidden window draws none; so a move that cannot be
//     seen is not played, and the scene is put where it was going at once.
//   - Otherwise, with still pictures: a trip arrives at once and the shot alone picks the picture, the menu
//     picture for the landing shot (behind every ordinary screen) and a second one from the same pool for every
//     other shot (behind the campaign).
//
// The interface does not wait for the scene to arrive. What belongs at a placement is drawn as soon as the scene is
// headed there, with the camera still on its way behind it, and whatever the player does next re-aims the camera at
// the newest placement. One thing only keeps it back: faster-than-light on a trip out to another body (see
// interfaceShown). The way back to the landing shot is never kept back. A held trip keeps it back too, for the
// caller that asked for the hold.

import { computed, reactive, readonly, watch } from "vue";
import type { Component } from "vue";
import { currentBackground } from "@renderer/logic/background";
import { brandingLogic } from "@renderer/logic/branding";
import { sceneDriver } from "@renderer/logic/scene-driver";
import type { SceneDriver, SceneMark } from "@renderer/logic/scene-driver";

/** A named shot of a body, at a site on it if it has sites. */
export interface Placement {
    shot: string;
    body: string;
    site?: string;
}

export type ScenePhase = "moving" | "held" | "arriving" | "arrived";

export interface ShowOptions {
    /** Be there at once, with no trip. */
    cut?: boolean;
    /** Set off but do not arrive until the same placement is shown again without a hold. */
    hold?: boolean;
}

// The still pictures' own record of where the scene is.
const pictured = reactive<{ to: Placement | null; phase: ScenePhase }>({ to: null, phase: "arrived" });

// The driver the scene goes through: the one registered, for as long as it says it is usable. None is the still
// pictures.
const driving = computed<SceneDriver | null>(() => (sceneDriver.value?.usable.value ? sceneDriver.value : null));

/** Whether the scene is a driver's camera rather than the still pictures. For drawing the background only. */
export function sceneHasCamera(): boolean {
    return !!driving.value;
}

/**
 * What draws the scene in place of the picture, and the key it is drawn under: a new key is a new canvas. Nothing
 * with still pictures, or until the driver is ready, so the picture stays up meanwhile. For drawing the background
 * only.
 */
export function sceneCanvas(): { component: Component; key: string | undefined } | null {
    const driver = driving.value;
    return driver?.ready.value ? { component: driver.canvas, key: driver.canvasKey.value } : null;
}

/**
 * Where the scene is or is heading, and how far it has got. Read-only for callers. `approach` is how far the camera
 * has come in on where it is going, 0 to 1: a screen that plays over the push-in (starting a mission) follows it.
 * With still pictures there is no push-in, and it is always 1.
 *
 * `travelling` is true while faster-than-light stands between the camera and where it is going: from the moment a
 * trip that has the effect sets off until the effect has gone from the screen. It is false while the camera settles
 * in after it, on every move that has none (within one body, or between its sites), and at rest. Still pictures have
 * no faster-than-light, and it is always false.
 *
 * `rush` is how fast a trip through faster-than-light is going, 0 to 1. It is 0 on every other move, and at rest.
 *
 * `mark` is where the site on show is marked on screen, for what is drawn beside the mark: see SceneMark. The mark
 * is part of what a driver draws, on the planet itself. It is null whenever there is none to be seen, and always
 * with still pictures, which have no place to mark: what stands beside a mark is then not drawn either.
 */
export const scene = readonly(
    reactive({
        to: computed<Placement | null>(() => (driving.value ? driving.value.report.value.to : pictured.to)),
        phase: computed<ScenePhase>(() => (driving.value ? driving.value.report.value.phase : pictured.phase)),
        approach: computed<number>(() => (driving.value ? driving.value.report.value.approach : 1)),
        travelling: computed<boolean>(() => (driving.value ? driving.value.report.value.travelling : false)),
        rush: computed<number>(() => driving.value?.report.value.rush ?? 0),
        mark: computed<SceneMark | null>(() => driving.value?.mark?.value ?? null),
    })
);

export const LANDING = "landing";

export function same(a: Placement | null | undefined, b: Placement | null | undefined): boolean {
    return !!a && !!b && a.shot === b.shot && a.body === b.body && (a.site ?? "") === (b.site ?? "");
}

/**
 * Whether the interface that belongs at a placement is drawn: the scene is there or headed there, and
 * faster-than-light is not keeping it back on the way. It does not wait for the camera to arrive. A trip out to
 * another body so shows nothing from setting off until its faster-than-light has cleared, and then the interface of
 * where it is going while the camera settles in; any other move shows it at once. Nothing is drawn over a held trip:
 * it is waiting on the caller that holds it.
 *
 * The way back to the landing shot is never kept back by faster-than-light. A trip out is part of what is told at
 * the place it goes to, and nothing is drawn over its effect; the way back is the player leaving, and the screens
 * they are going back to are up from the moment the camera sets off, whatever the effect is doing behind them.
 */
export function interfaceShown(at: Placement | null | undefined): boolean {
    const keptBack = scene.travelling && scene.to?.shot !== LANDING;
    return same(scene.to, at) && !keptBack && scene.phase !== "held";
}

const pictures: { menu?: string; campaign?: string } = {};

// Where the content has art of its own for a placement (a mission's background picture, from its content pack), a
// caller can say how to find it. The scene asks before falling back to the pool. One resolver at a time.
type PictureResolver = (to: Placement) => string | undefined;
let contentPicture: PictureResolver | undefined;

export function setContentPictures(resolver: PictureResolver | undefined): void {
    contentPicture = resolver;
}

function pick(exclude?: string): string | undefined {
    const pool = brandingLogic.backgroundPool();
    const choices = pool.length > 1 ? pool.filter((url) => url !== exclude) : pool;
    return choices[Math.floor(Math.random() * choices.length)];
}

// Where the scene was before the request on show.
let from: Placement | null = null;

// The picture for a placement: the menu picture behind the landing shot, the campaign picture behind any other.
function paint(to: Placement): void {
    if (to.shot === LANDING) {
        currentBackground.value = pictures.menu ?? currentBackground.value ?? pick();
        pictures.menu = currentBackground.value;
        return;
    }
    // Remember the menu picture as it is now (the debug sidebar can change it), then show the content's picture for
    // this placement, or else the campaign picture.
    if (from?.shot === LANDING || !pictures.menu) pictures.menu = currentBackground.value ?? pick();
    pictures.campaign ??= pick(pictures.menu);
    currentBackground.value = contentPicture?.(to) ?? pictures.campaign;
}

// The last request, so that whichever way the scene is drawn can be brought to it when that changes.
let asked: Placement | null = null;

/** Go to a placement. The last request wins; asking again for where the scene already is does nothing. */
export function show(to: Placement, how: ShowOptions = {}): void {
    asked = { ...to };
    const driver = driving.value;
    if (driver) {
        driver.show(to, how);
        if (document.hidden) driver.skip();
        return;
    }
    showPicture(to, how);
}

// A window that is hidden (minimised, or wholly behind other windows) is given no frames until it is seen again, so
// a move playing when it is hidden ends there and then, as one asked for while it is hidden does in show(). An
// interface kept back by a trip is then never left waiting on a window nobody is looking at.
document.addEventListener("visibilitychange", () => {
    if (document.hidden) sceneDriver.value?.skip();
});

function showPicture(to: Placement, how: ShowOptions): void {
    const again = same(pictured.to, to);
    if (again && !how.hold && pictured.phase !== "held") return;
    from = pictured.to;
    pictured.to = { ...to };
    if (how.hold && !how.cut) {
        // A still picture has no trip to wait in, so it waits before setting off: the picture changes on release.
        pictured.phase = "held";
        return;
    }
    paint(to);
    pictured.phase = "arrived";
}

/**
 * Whether two placements are on the same body of the driver's world: a move between them stays on that body. Only
 * a driver can tell; with still pictures it is always false, so nothing that depends on it changes there.
 */
export function onSameBody(a: Placement | null | undefined, b: Placement | null | undefined): boolean {
    return !!driving.value && driving.value.sameBody(a, b);
}

// When the way the scene is drawn changes (a driver becomes usable, stops being so or fails, or another takes its
// place), the new way is put straight where the scene was last asked to be.
watch(driving, (driver) => {
    if (!asked) return;
    if (driver) driver.show(asked, { cut: true });
    else showPicture(asked, { cut: true });
});

/** Choose the pictures again, as when the background pool changes. The scene keeps where it is. */
export function forgetScenePictures(): void {
    delete pictures.menu;
    delete pictures.campaign;
}

/** For tests: back to nothing shown. */
export function resetScene(): void {
    contentPicture = undefined;
    from = null;
    asked = null;
    pictured.to = null;
    pictured.phase = "arrived";
    delete pictures.menu;
    delete pictures.campaign;
}
