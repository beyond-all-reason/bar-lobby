// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Valve's Steamworks SDK licence allows its library to be shipped with our app, not published. Developers on
// the Steam team keep a copy in a gitignored folder; this catches one committed anyway, as `git add -f` would.

import { execFileSync } from "child_process";
import path from "path";

const forbiddenNames = [/^steam_api(64)?\.dll$/i, /^steam_api(64)?\.lib$/i, /^libsteam_api\.(so|dylib)$/i, /^steam_appid\.txt$/i];
const forbiddenDirs = [/^steamworks\//, /(^|\/)steamworks_sdk\//];

export function findSteamworksFiles(trackedFiles: string[]): string[] {
    return trackedFiles.filter((file) => {
        const name = file.slice(file.lastIndexOf("/") + 1);

        return forbiddenNames.some((pattern) => pattern.test(name)) || forbiddenDirs.some((pattern) => pattern.test(file));
    });
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
    // The index, so a file staged with `git add -f` fails before it is committed too.
    const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
    const found = findSteamworksFiles(tracked);
    if (found.length > 0) {
        console.error("Steamworks SDK files must not be committed to this repository:");
        for (const file of found) {
            console.error(`  ${file}`);
        }
        process.exit(1);
    }
    console.log("No Steamworks SDK files tracked.");
}
