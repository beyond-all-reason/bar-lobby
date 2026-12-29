// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { editorScript } from "@main/team-game/editor-session";

describe("editorScript", () => {
    it("opens the mission editor on a blank canvas of the team game", () => {
        const script = editorScript("mission", 1765630000);
        expect(script).toContain("gametype=BAR-team.sdd;");
        expect(script).toContain("mapname=Editor Flat 8x8 s1765630000;");
        expect(script).toContain("initblank=1;");
        expect(script).toContain("mapeditor=1;");
        expect(script).toContain("me_editor=1;");
        expect(script).toContain("me_hostport=8452;");
        expect(script).toContain("[team15]");
        expect(script).not.toContain("[team16]");
    });

    it("leaves the mission editor out of a map editor session", () => {
        const script = editorScript("map", 1765630000);
        expect(script).toContain("mapeditor=1;");
        expect(script).not.toContain("me_editor");
        expect(script).not.toContain("me_hostport");
    });

    it("keeps its braces balanced", () => {
        const script = editorScript("mission");
        expect(script.split("{").length).toBe(script.split("}").length);
    });
});
