// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The one way into this folder. The rest of the client names no file in here: it looks for this entry by pattern
// (see @renderer/logic/scene-driver) and calls what it gives, which registers the planet scene as the scene's driver
// and its development tools with it. Take the folder away and the client is the still pictures, with nothing else to
// change.

import { computed, defineAsyncComponent, watch } from "vue";
import { brandingLogic } from "@renderer/logic/branding";
import type { SceneRegistry } from "@renderer/logic/scene-driver";
import { planetDirector } from "@renderer/scene3d/director";

// Loaded only when used, so a client without planets never loads the 3D code.
const SceneCanvas = defineAsyncComponent({
    loader: () => import("@renderer/scene3d/SceneCanvas.vue"),
    // Without the 3D code the scene goes back to the pictures rather than leaving the background empty.
    onError: (error, _retry, fail) => {
        planetDirector.fail(error);
        fail();
    },
});

// Development only, and loaded apart from the scene itself: the panel is not needed to draw anything.
const SceneCameraSettings = defineAsyncComponent(() => import("@renderer/scene3d/dev/SceneCameraSettings.vue"));

export default function install(registry: SceneRegistry): void {
    // The planet data follows the pack: loaded when branded mode has planets, dropped when not.
    watch(
        () => brandingLogic.planetsBase(),
        (base) => void planetDirector.use(base),
        { immediate: true }
    );

    registry.registerDriver({
        // Planets are drawn when the pack has them and their data has not failed to load.
        usable: computed(() => brandingLogic.has("planets") && planetDirector.usable.value),
        ready: planetDirector.ready,
        report: planetDirector.report,
        show: planetDirector.show,
        skip: planetDirector.skip,
        sameBody: planetDirector.sameWorldBody,
        canvas: SceneCanvas,
        // Another pack is another canvas.
        canvasKey: computed(() => planetDirector.pack.value?.base),
    });

    registry.registerDevTool({ id: "camera", label: "Scene Camera", panel: SceneCameraSettings });
}
