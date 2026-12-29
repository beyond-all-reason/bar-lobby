// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { GameVersion } from "@main/content/game/game-version";
import type { LuaOption } from "@main/content/game/lua-options";
import { reactive, shallowReadonly, watch } from "vue";

export enum GameStatus {
    LOADING,
    RUNNING,
    CLOSED,
}

const state: {
    isInitialized: boolean;
    status: GameStatus;
    selectedGameVersion?: GameVersion;
    optionsMap?: Record<string, LuaOption & { section: string }>;
    availableGameVersions: Map<string, GameVersion>;
} = reactive({
    isInitialized: false,
    status: GameStatus.CLOSED,
    availableGameVersions: new Map(),
});

// Expose a shallow readonly view so top-level fields and the availableGameVersions map cannot be mutated outside
// gameActions, while keeping GameVersion entries assignable to existing battle/component APIs.
export const gameStore: Readonly<{
    isInitialized: boolean;
    status: GameStatus;
    selectedGameVersion?: GameVersion;
    optionsMap?: Readonly<Record<string, LuaOption & { section: string }>>;
    availableGameVersions: ReadonlyMap<string, GameVersion>;
}> = shallowReadonly(state);

watch(
    () => state.selectedGameVersion,
    (latestGameVersion) => {
        if (latestGameVersion) {
            state.optionsMap = latestGameVersion.luaOptionSections.reduce(
                (acc, section) => {
                    for (const option of section.options) {
                        acc[option.key] = { ...option, section: section.name };
                    }
                    return acc;
                },
                {} as Record<string, LuaOption & { section: string }>
            );
        }
    }
);

export const gameActions = {
    addVersions(versions: GameVersion[]) {
        for (const version of versions) {
            state.availableGameVersions.set(version.gameVersion, version);
        }
    },
    selectVersion(version?: GameVersion) {
        state.selectedGameVersion = version;
    },
    clearVersions() {
        state.availableGameVersions.clear();
        state.selectedGameVersion = undefined;
    },
    setStatus(status: GameStatus) {
        state.status = status;
    },
    initialized() {
        state.isInitialized = true;
    },
};
