// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The scene's driver: the one place where something other than the still pictures offers to draw the scene. A driver
// has a camera of its own and reports where that camera really is; the scene (see scene.ts) goes through it while it
// is usable, and draws still pictures whenever it is not, or when there is none.
//
// A driver is not part of every build. Its code lives in a folder of its own that a build may leave out, and it
// makes itself known here through that folder's one entry file. The entry is looked for by pattern, not imported by
// name, so that nothing outside the folder names a file that may not be there: with the folder gone the pattern
// matches nothing, no driver is registered, and the scene is the still pictures. Nothing else outside that folder
// may reach into it (tools/check-scene-boundary.ts checks).

import { computed, shallowReactive, shallowRef } from "vue";
import type { Component, ComputedRef, Ref, ShallowRef } from "vue";
import type { Placement, ScenePhase, ShowOptions } from "@renderer/logic/scene";

/** Where a driver's camera is or is heading, and how far it has come in on it, 0 to 1. */
export interface SceneReport {
    to: Placement | null;
    phase: ScenePhase;
    approach: number;
    /**
     * Faster-than-light stands between the camera and where it is going: the move on show is a trip that has the
     * effect, and the effect has not gone from the screen yet. True from the moment such a trip sets off (its way
     * out, the effect coming up, staying on and fading), false once the effect is off and the camera is settling in,
     * for every move that has no faster-than-light, and at rest.
     */
    travelling: boolean;
    /**
     * On a trip that goes through faster-than-light, how fast it is going, as a share of the fastest it does: it comes
     * up to 1 in the thick of it and goes down again. 0 on any other move. Left out at rest, and by a driver that does not tell.
     */
    rush?: number;
}

/**
 * Where a driver has drawn the mark of the site on show, for what the interface draws beside it (the site's name, a
 * line to it). The mark itself is the driver's, part of what it draws: the interface draws none. `x` and `y` are
 * its middle as shares of the width and height of the design's frame, the one the campaign screens are laid out in
 * (0 to 1 across the frame, beyond in a window wider or taller than it); `radius` is how far out the mark reaches
 * from there, as a share of the frame's height.
 */
export interface SceneMark {
    x: number;
    y: number;
    radius: number;
}

/** What the scene needs of whatever draws it in place of the still pictures. */
export interface SceneDriver {
    /** It can draw the scene: it is starting up, or ready. False is how it says it is off or has failed. */
    usable: Readonly<Ref<boolean>>;
    /** It has something to draw now. Until then the still picture stays up. */
    ready: Readonly<Ref<boolean>>;
    /** Worked out from its camera's real state. */
    report: Readonly<Ref<SceneReport>>;
    /**
     * Where the mark of the site on show is, followed frame by frame as the camera moves. Null whenever no mark is
     * to be seen: the placement names no site, the camera is on its way to another place (the mark of the place it
     * left has gone, and the mark of the place it is going to is drawn as it arrives), or the site is out of sight.
     * A driver that marks nothing leaves this out.
     */
    mark?: Readonly<Ref<SceneMark | null>>;
    /** Go to a placement. The last request wins. */
    show(to: Placement, how?: ShowOptions): void;
    /** End the move on show without playing it, for when nobody can see it played. A held move stays held. */
    skip(): void;
    /** Whether two placements are on the same body of its world. */
    sameBody(a: Placement | null | undefined, b: Placement | null | undefined): boolean;
    /** What the background draws in place of the picture. It takes `blur` and says `ready` once it has drawn. */
    canvas: Component;
    /** Changes when the canvas has to be made anew. */
    canvasKey: Readonly<Ref<string | undefined>>;
}

/** A development tool that comes with a driver: a button in the debug sidebar that opens a panel. */
export interface SceneDevTool {
    id: string;
    /** On its button. Plain English, as development tools are not translated. */
    label: string;
    /** Shown or not by its `modelValue`. */
    panel: Component;
}

/** What a driver's entry file is handed to make itself known with. */
export interface SceneRegistry {
    registerDriver: typeof registerSceneDriver;
    registerDevTool: typeof registerSceneDevTool;
}

const driver = shallowRef<SceneDriver | null>(null);
const devTools = shallowReactive<SceneDevTool[]>([]);

/** The driver registered, or none. */
export const sceneDriver: Readonly<ShallowRef<SceneDriver | null>> = driver;

/** The development tools registered, in the order they came. */
export const sceneDevTools: readonly SceneDevTool[] = devTools;

/**
 * The development tools to offer: those registered, while the driver can draw the scene. When it cannot there is
 * nothing for them to work on, so they are not offered at all, button or panel.
 */
export const sceneDevToolsOffered: ComputedRef<readonly SceneDevTool[]> = computed(() => (driver.value?.usable.value ? [...devTools] : []));

/**
 * Make this the scene's driver. There is one at a time: a second takes the place of the first, which is asked
 * nothing more. Gives a way to take it away again, which does nothing once another has taken its place.
 */
export function registerSceneDriver(next: SceneDriver): () => void {
    driver.value = next;
    return () => {
        if (driver.value === next) driver.value = null;
    };
}

/** Add a development tool, in place of one of the same id. */
export function registerSceneDevTool(tool: SceneDevTool): void {
    const at = devTools.findIndex((other) => other.id === tool.id);
    if (at < 0) devTools.push(tool);
    else devTools[at] = tool;
}

/** For tests: no driver and no development tools, as in a build without any. */
export function resetSceneDriver(): void {
    driver.value = null;
    devTools.length = 0;
}

// The entry of the folder that brings a driver, when this build has it. It gives one function, which registers what
// the folder has. The pattern must stay a literal: that is what lets the build see that it matches nothing.
const entries = import.meta.glob<(registry: SceneRegistry) => void>("../scene3d/entry.ts", { eager: true, import: "default" });
for (const install of Object.values(entries)) install({ registerDriver: registerSceneDriver, registerDevTool: registerSceneDevTool });
