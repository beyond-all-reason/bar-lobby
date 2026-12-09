// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repo = path.resolve(__dirname, "../../..");

function readRepoFile(...parts: string[]) {
    return fs.readFileSync(path.join(repo, ...parts), "utf8");
}

function parseSemver(version: string): [number, number, number] {
    const match = version.trim().match(/^(\d+)\.(\d+)\.(\d+)$/);
    if (!match) {
        throw new Error(`Expected semver X.Y.Z, got ${JSON.stringify(version)}`);
    }
    return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function satisfiesCaretRange(version: string, range: string): boolean {
    const match = range.trim().match(/^\^(\d+)\.(\d+)\.(\d+)$/);
    if (!match) return false;
    const [reqMajor, reqMinor, reqPatch] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const [major, minor, patch] = parseSemver(version);
    if (major !== reqMajor) return false;
    if (minor !== reqMinor) return minor > reqMinor;
    return patch >= reqPatch;
}

describe("Node.js version configuration", () => {
    const nvmrc = readRepoFile(".nvmrc").trim();
    const pkg = JSON.parse(readRepoFile("package.json")) as { engines?: { node?: string } };
    const lock = JSON.parse(readRepoFile("package-lock.json")) as { packages?: Record<string, { engines?: { node?: string } }> };

    it("keeps .nvmrc, .mise.toml, package.json, package-lock.json, and README.md aligned", () => {
        const [major, minor] = parseSemver(nvmrc);
        const expectedEngine = `^${nvmrc}`;

        expect(pkg.engines?.node).toBe(expectedEngine);
        expect(lock.packages?.[""]?.engines?.node).toBe(expectedEngine);

        const mise = readRepoFile(".mise.toml");
        expect(mise).toMatch(new RegExp(`^node\\s*=\\s*"${major}\\.${minor}"$`, "m"));

        const readme = readRepoFile("README.md");
        expect(readme).toContain(`[Node.js ${nvmrc}]`);
    });

    it("is satisfied by the running Node.js version", () => {
        const engineRange = pkg.engines?.node ?? "";

        expect(satisfiesCaretRange(process.versions.node, engineRange), `Node ${process.versions.node} does not satisfy ${engineRange}`).toBe(true);
    });

    it.each(["tests.yml", "build.yml", "release.yml"])("reads .nvmrc in .github/workflows/%s", (workflow) => {
        const contents = readRepoFile(".github", "workflows", workflow);

        expect(contents).toMatch(/node-version-file:\s*\.nvmrc/);
    });
});
