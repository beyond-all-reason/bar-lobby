// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { allowedWayIn, findSceneReaches, isOutsideScene } from "../../../tools/check-scene-boundary";

// The package's name is put into the lines below from here, so a search of the source and tests for imports of the
// package finds none in this file either.
const pkg = "three";

const lines = (file: string, source: string) => findSceneReaches(file, source).map((problem) => problem.line);

describe("isOutsideScene", () => {
    it("reads source and tests", () => {
        expect(isOutsideScene("src/renderer/logic/scene.ts")).toBe(true);
        expect(isOutsideScene("src/renderer/App.vue")).toBe(true);
        expect(isOutsideScene("src/main/main.ts")).toBe(true);
        expect(isOutsideScene("tests/unit/renderer/scene-logic.spec.ts")).toBe(true);
        expect(isOutsideScene("tests/setup.renderer.mts")).toBe(true);
    });

    it("leaves the held folders alone, and whatever is not code", () => {
        expect(isOutsideScene("src/renderer/scene3d/entry.ts")).toBe(false);
        expect(isOutsideScene("src/renderer/scene3d/dev/Panel.vue")).toBe(false);
        expect(isOutsideScene("tests/unit/renderer/scene3d/fixture.ts")).toBe(false);
        expect(isOutsideScene("REUSE.toml")).toBe(false);
        expect(isOutsideScene("lang/en/lobby.json")).toBe(false);
        expect(isOutsideScene("tools/check-scene-boundary.ts")).toBe(false);
    });

    it("does not let a folder that only starts with the same name pass as the held one", () => {
        expect(isOutsideScene("src/renderer/scene3d-tools/x.ts")).toBe(true);
    });
});

describe("findSceneReaches", () => {
    it("finds an import of the folder by alias or by a relative path", () => {
        const source = [
            'import { a } from "@renderer/scene3d/director";',
            "import b from '../scene3d/SceneCanvas.vue';",
            'import type { C } from "./scene3d";',
            'export * from "../../scene3d/rig";',
        ].join("\n");

        expect(lines("src/renderer/components/misc/Background.vue", source)).toEqual([1, 2, 3, 4]);
    });

    it("finds a dynamic import, a glob and a test mock", () => {
        const source = [
            'const load = () => import("@renderer/scene3d/SceneCanvas.vue");',
            'const all = import.meta.glob("../scene3d/**/*.ts");',
            'vi.mock("@renderer/scene3d/director", () => ({}));',
            "const later = import(`@renderer/scene3d/${name}.ts`);",
        ].join("\n");

        expect(lines("tests/unit/renderer/x.spec.ts", source)).toEqual([1, 2, 3, 4]);
    });

    it("finds the folder's own package used outside it", () => {
        const source = [
            `import * as THREE from "${pkg}";`,
            `import { OrbitControls } from "${pkg}/examples/jsm/controls/OrbitControls.js";`,
            `const three = await import("${pkg}");`,
            `vi.mock("${pkg}");`,
            `import "${pkg}";`,
        ].join("\n");

        expect(lines("src/renderer/components/misc/x.ts", source)).toEqual([1, 2, 3, 4, 5]);
    });

    it("lets the one entry pattern through, in the one file that may have it", () => {
        const source = `const entries = import.meta.glob(${allowedWayIn.text}, { eager: true });`;

        expect(lines(allowedWayIn.file, source)).toEqual([]);
        expect(lines("src/renderer/logic/scene.ts", source)).toEqual([1]);
    });

    it("lets nothing else through in that file", () => {
        expect(lines(allowedWayIn.file, 'import { director } from "../scene3d/director";')).toEqual([1]);
        expect(lines(allowedWayIn.file, 'const entries = import.meta.glob("../scene3d/*.ts");')).toEqual([1]);
        expect(lines(allowedWayIn.file, `const a = import.meta.glob(${allowedWayIn.text}); import b from "@renderer/scene3d/rig";`)).toEqual([1]);
    });

    it("leaves alone what only sounds alike", () => {
        const source = [
            "// The driver's code lives in a folder of its own; see @renderer/scene3d for the one in this build.",
            'import { scene } from "@renderer/logic/scene";',
            'import x from "@renderer/scene3dish/x";',
            `const count = "${pkg}";`,
            'const label = t("lobby.three");',
            `import y from "${pkg}-of-a-kind";`,
            "// With three of them shown, the from and to are the same.",
        ].join("\n");

        expect(lines("src/renderer/components/misc/x.ts", source)).toEqual([]);
    });

    it("says where it found each", () => {
        expect(findSceneReaches("src/a.ts", 'const a = 1;\n    import b from "@renderer/scene3d/b";')).toEqual([{ file: "src/a.ts", line: 2, text: 'import b from "@renderer/scene3d/b";' }]);
    });
});
