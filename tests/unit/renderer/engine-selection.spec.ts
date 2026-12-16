// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { EngineVersion } from "@main/content/engine/engine-version";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { listAvailableVersions } = vi.hoisted(() => ({
    listAvailableVersions: vi.fn(),
}));
const infos = vi.hoisted(() => ({ current: undefined as { installDefaults: { engine?: string; game?: string } | undefined } | undefined }));

vi.mock("@renderer/api/notifications", () => ({ notificationsApi: { alert: vi.fn() } }));
vi.mock("@renderer/store/contents.store", () => ({ onContentSettled: vi.fn() }));
vi.mock("@renderer/store/config.store", () => ({ configStore: { defaultEngineVersion: "2026.07.04" } }));
vi.mock("@renderer/store/infos.store", async () => {
    const { reactive: vueReactive } = await import("vue");
    const store = vueReactive({ installDefaults: undefined as { engine?: string; game?: string } | undefined });
    infos.current = store;
    return { infosStore: store };
});
vi.stubGlobal("window", Object.assign(window, { engine: { listAvailableVersions } }));

import { defaultEngineInstalled, enginesStore, refreshEnginesStore, selectEngineVersion } from "@renderer/store/engine.store";

const OLDER = "2025.01.5";
const NEWER = "2026.10.1";
const DEFAULT_ENGINE_VERSION = "2026.07.04";

function engine(id: string, installed: boolean): EngineVersion {
    return { id, ais: [], installed } as EngineVersion;
}

// Available versions arrive newest first, which is what "newest installed" leans on.
function available(...versions: EngineVersion[]) {
    listAvailableVersions.mockResolvedValue(versions);
}

describe("engine version selection", () => {
    beforeEach(async () => {
        listAvailableVersions.mockReset();
        selectEngineVersion(undefined);
        enginesStore.availableEngineVersions = [];
        infos.current!.installDefaults = undefined;
    });

    it("prefers the default version once it is installed", async () => {
        available(engine(OLDER, true), engine(DEFAULT_ENGINE_VERSION, true), engine(NEWER, true));

        await refreshEnginesStore();

        expect(enginesStore.selectedEngineVersion?.id).toBe(DEFAULT_ENGINE_VERSION);
        expect(defaultEngineInstalled.value).toBe(true);
    });

    // A client whose default version was bumped while the player was away still has a working engine.
    it("falls back to the newest installed engine when the default is not installed", async () => {
        available(engine(DEFAULT_ENGINE_VERSION, false), engine(OLDER, true));

        await refreshEnginesStore();

        expect(enginesStore.selectedEngineVersion?.id).toBe(OLDER);
        expect(defaultEngineInstalled.value).toBe(false);
    });

    // Selection has to follow the refreshed list, not hold an object from an earlier one.
    it("sees the default become installed without anything re-selecting it", async () => {
        available(engine(DEFAULT_ENGINE_VERSION, false));
        await refreshEnginesStore();
        expect(enginesStore.selectedEngineVersion?.installed).toBe(false);

        available(engine(DEFAULT_ENGINE_VERSION, true));
        await refreshEnginesStore();

        expect(enginesStore.selectedEngineVersion?.installed).toBe(true);
    });

    it("keeps an explicit choice ahead of the default", async () => {
        available(engine(OLDER, true), engine(DEFAULT_ENGINE_VERSION, true));
        await refreshEnginesStore();

        selectEngineVersion(engine(OLDER, true));

        expect(enginesStore.selectedEngineVersion?.id).toBe(OLDER);
    });

    it("drops an explicit choice that is no longer installed", async () => {
        available(engine(OLDER, true), engine(DEFAULT_ENGINE_VERSION, true));
        await refreshEnginesStore();
        selectEngineVersion(engine(OLDER, true));

        available(engine(OLDER, false), engine(DEFAULT_ENGINE_VERSION, true));
        await refreshEnginesStore();

        expect(enginesStore.selectedEngineVersion?.id).toBe(DEFAULT_ENGINE_VERSION);
    });

    // The remote config can name an engine this install never had, so the install's own default comes first.
    it("prefers the install's default engine over the remote config's", async () => {
        infos.current!.installDefaults = { engine: OLDER };
        available(engine(OLDER, true), engine(DEFAULT_ENGINE_VERSION, true), engine(NEWER, true));

        await refreshEnginesStore();

        expect(enginesStore.selectedEngineVersion?.id).toBe(OLDER);
    });

    it("counts the install's default engine as the default one installed", async () => {
        infos.current!.installDefaults = { engine: OLDER };
        available(engine(DEFAULT_ENGINE_VERSION, false), engine(OLDER, true));

        await refreshEnginesStore();

        expect(defaultEngineInstalled.value).toBe(true);
    });

    it("keeps an explicit choice ahead of the install's default engine", async () => {
        infos.current!.installDefaults = { engine: OLDER };
        available(engine(NEWER, true), engine(OLDER, true));
        await refreshEnginesStore();

        selectEngineVersion(engine(NEWER, true));

        expect(enginesStore.selectedEngineVersion?.id).toBe(NEWER);
    });

    it("reports the default version even when nothing is installed", async () => {
        available(engine(DEFAULT_ENGINE_VERSION, false));

        await refreshEnginesStore();

        expect(enginesStore.selectedEngineVersion?.id).toBe(DEFAULT_ENGINE_VERSION);
    });
});
