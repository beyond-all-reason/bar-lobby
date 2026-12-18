// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The scene driver's code is one folder (and its tests another) that a build may leave out, so nothing outside may
// reach into it: an import of a file that is not there breaks the build that leaves it out. The folder makes itself
// known through its entry file, which src/renderer/logic/scene-driver.ts looks for by pattern. This catches any
// other way in: an import, a dynamic import, a glob or a test mock that names the folder, and any use of the one
// package that only the folder uses.

import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";

/** The folders that are the held part: everything in them may be absent. */
export const sceneFolders = ["src/renderer/scene3d/", "tests/unit/renderer/scene3d/"];

/** The one place outside that names the folder, and the only thing it may say of it. */
export const allowedWayIn = { file: "src/renderer/logic/scene-driver.ts", text: '"../scene3d/entry.ts"' };

// This check's own tests hold lines like the ones it looks for.
const exempt = ["tests/unit/tools/check-scene-boundary.spec.ts"];

const checkedFiles = /^(src|tests)\/.*\.(ts|mts|cts|js|mjs|cjs|vue)$/;
// A quoted path with the folder's name as one of its parts, however it is reached: by alias, relatively or in a glob.
const namesFolder = /(["'`])(?:[^"'`\n]*\/)?scene3d(?:\/[^"'`\n]*)?\1/g;
// The package the folder alone uses, as a module name: in `from`, `import()`, `require()` or a mock.
const namesPackage = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bmock\s*\(\s*|\bimport\s+)(["'`])three(?:\/[^"'`\n]*)?\1/g;

export interface BoundaryProblem {
    file: string;
    line: number;
    text: string;
}

/** Whether a tracked file is one this check reads: source or tests, outside the held folders. */
export function isOutsideScene(file: string): boolean {
    return checkedFiles.test(file) && !sceneFolders.some((folder) => file.startsWith(folder)) && !exempt.includes(file);
}

/** The places in one file's text that reach into the held folders or use their package. */
export function findSceneReaches(file: string, source: string): BoundaryProblem[] {
    const problems: BoundaryProblem[] = [];
    source.split("\n").forEach((text, index) => {
        const reaches = [...text.matchAll(namesFolder), ...text.matchAll(namesPackage)].map((match) => match[0]);
        const allowed = file === allowedWayIn.file ? allowedWayIn.text : undefined;
        if (reaches.some((reach) => reach !== allowed)) problems.push({ file, line: index + 1, text: text.trim() });
    });

    return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
    // The index, so a file that has only been staged is checked too.
    const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
    const problems = tracked.filter((file) => isOutsideScene(file) && fs.existsSync(file)).flatMap((file) => findSceneReaches(file, fs.readFileSync(file, "utf8")));
    if (problems.length > 0) {
        console.error(`Only ${allowedWayIn.file} may name the scene driver's folder, and only its entry file. Found:`);
        for (const { file, line, text } of problems) {
            console.error(`  ${file}:${line}  ${text}`);
        }
        process.exit(1);
    }
    console.log("Nothing outside the scene driver's folder reaches into it.");
}
