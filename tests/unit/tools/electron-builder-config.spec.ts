// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface ElectronBuilderConfig {
    asar?: boolean;
    productName?: string;
    files?: unknown;
    asarUnpack?: unknown;
    nsis?: { include?: string };
    win?: { extraResources?: unknown };
    afterPack?: (context: { electronPlatformName: string; appOutDir: string }) => Promise<void>;
}

const fsPromisesMock = vi.hoisted(() => ({
    chmod: vi.fn<(filePath: string, mode: number) => Promise<void>>(async () => undefined),
    readdir: vi.fn<(dirPath: string) => Promise<string[]>>(async () => ["x64", "arm64"]),
}));

vi.mock("fs/promises", () => fsPromisesMock);

const repo = path.resolve(__dirname, "../../..");
const builderConfigPath = path.join(repo, "electron-builder.ts");
const config = ((await import(pathToFileURL(builderConfigPath).href)) as { default: ElectronBuilderConfig }).default;

describe("electron-builder configuration", () => {
    beforeEach(() => {
        fsPromisesMock.chmod.mockClear();
        fsPromisesMock.readdir.mockClear();
    });

    it("keeps native and external runtime binaries included and unpacked from asar", () => {
        expect(config.asar).toBe(true);

        const files = Array.isArray(config.files) ? config.files : [];
        const asarUnpack = Array.isArray(config.asarUnpack) ? config.asarUnpack : [];

        for (const moduleDir of ["node_modules/7zip-bin", "node_modules/steamworks-ffi-node", "node_modules/koffi", "node_modules/@koromix"]) {
            expect(files).toContain(`./${moduleDir}/**`);
            expect(asarUnpack).toContain(`${moduleDir}/**`);
        }
    });

    it("references existing Windows installer and CA certificate build assets", () => {
        expect(config.nsis?.include).toBe("build/installer.nsh");
        expect(fs.existsSync(path.join(repo, config.nsis!.include!))).toBe(true);

        const extraResources = Array.isArray(config.win?.extraResources) ? config.win.extraResources : [];
        expect(extraResources).toContainEqual({ from: "buildResources/cacert.pem", to: "cacert.pem" });
        expect(fs.existsSync(path.join(repo, "buildResources/cacert.pem"))).toBe(true);
    });

    it("restores executable permissions on Linux 7za binaries in afterPack", async () => {
        expect(typeof config.afterPack).toBe("function");

        await config.afterPack!({ electronPlatformName: "win32", appOutDir: "/dist/win-unpacked" });
        expect(fsPromisesMock.readdir).not.toHaveBeenCalled();
        expect(fsPromisesMock.chmod).not.toHaveBeenCalled();

        await config.afterPack!({ electronPlatformName: "linux", appOutDir: "/dist/linux-unpacked" });
        const expectedBinDir = path.join("/dist/linux-unpacked", "resources", "app.asar.unpacked", "node_modules", "7zip-bin", "linux");
        expect(fsPromisesMock.readdir).toHaveBeenCalledWith(expectedBinDir);
        expect(fsPromisesMock.chmod).toHaveBeenCalledWith(path.join(expectedBinDir, "x64", "7za"), 0o755);
        expect(fsPromisesMock.chmod).toHaveBeenCalledWith(path.join(expectedBinDir, "arm64", "7za"), 0o755);
    });
});
