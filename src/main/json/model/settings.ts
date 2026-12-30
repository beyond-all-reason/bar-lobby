// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { Type } from "@sinclair/typebox";

import { UI_SCALE_MAX, UI_SCALE_MIN } from "@main/config/window";
import { DEFAULT_TEAM_GAME_REPOSITORY } from "@shared/team-game";

// About this machine and install, so shared by every profile on it.
export const deviceSettingsSchema = Type.Object({
    fullscreen: Type.Boolean({ default: true }),
    maximized: Type.Boolean({ default: false }),
    windowWidth: Type.Number({ default: 1280 }),
    windowHeight: Type.Number({ default: 720 }),
    displayId: Type.Optional(Type.Number()),
    uiScale: Type.Union([Type.Number({ minimum: UI_SCALE_MIN, maximum: UI_SCALE_MAX }), Type.Null()], { default: null }),
    devMode: Type.Boolean({ default: false }),
    assetsPath: Type.String({ default: "" }),
    // Dev mode: the git repository and branch the team game folder follows.
    teamGameRepository: Type.String({ default: DEFAULT_TEAM_GAME_REPOSITORY }),
    teamGameBranch: Type.String({ default: "team-release" }),
});

// The player's own, kept per profile, but only on this computer.
export const profileSettingsSchema = Type.Object({
    loginAutomatically: Type.Boolean({ default: true }),
    useDefaultServer: Type.Boolean({ default: true }),
    lobbyServerOverride: Type.String({ default: "" }),
    customServerList: Type.Array(Type.String(), { default: [] }),
});

// The player's preferences, which Steam Cloud carries between their computers.
export const syncedSettingsSchema = Type.Object({
    skipIntro: Type.Boolean({ default: false }),
    sfxVolume: Type.Number({ default: 5, minimum: 0, maximum: 100 }),
    musicVolume: Type.Number({ default: 5, minimum: 0, maximum: 100 }),
    endedNormallyFilter: Type.Union([Type.Literal("true"), Type.Literal("false"), Type.Literal("null")], { default: "null" }),
    language: Type.Union([Type.String(), Type.Null()], { default: null }),
    // Map spring names. Unset until the renderer fills it from the map database, which held favorites before profiles.
    favoriteMaps: Type.Optional(Type.Array(Type.String())),
});

export const settingsSchema = Type.Object({ ...deviceSettingsSchema.properties, ...profileSettingsSchema.properties, ...syncedSettingsSchema.properties });
