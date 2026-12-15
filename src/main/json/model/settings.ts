// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { Type } from "@sinclair/typebox";

import { UI_SCALE_MAX, UI_SCALE_MIN } from "@main/config/window";
import { DEFAULT_TEAM_GAME_REPOSITORY } from "@shared/team-game";

export const settingsSchema = Type.Object({
    fullscreen: Type.Boolean({ default: true }),
    maximized: Type.Boolean({ default: false }),
    windowWidth: Type.Number({ default: 1280 }),
    windowHeight: Type.Number({ default: 720 }),
    displayId: Type.Optional(Type.Number()),
    uiScale: Type.Union([Type.Number({ minimum: UI_SCALE_MIN, maximum: UI_SCALE_MAX }), Type.Null()], { default: null }),
    skipIntro: Type.Boolean({ default: false }),
    sfxVolume: Type.Number({ default: 5, minimum: 0, maximum: 100 }),
    musicVolume: Type.Number({ default: 5, minimum: 0, maximum: 100 }),
    loginAutomatically: Type.Boolean({ default: true }),
    devMode: Type.Boolean({ default: false }),
    useDefaultServer: Type.Boolean({ default: true }),
    lobbyServerOverride: Type.String({ default: "" }),
    customServerList: Type.Array(Type.String(), { default: [] }),
    endedNormallyFilter: Type.Union([Type.Literal("true"), Type.Literal("false"), Type.Literal("null")], { default: "null" }),
    assetsPath: Type.String({ default: "" }),
    language: Type.Union([Type.String(), Type.Null()], { default: null }),
    // Dev mode: the git repository and branch the team game folder follows.
    teamGameRepository: Type.String({ default: DEFAULT_TEAM_GAME_REPOSITORY }),
    teamGameBranch: Type.String({ default: "team-release" }),
});
