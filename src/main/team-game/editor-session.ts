// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { TEAM_GAME_FOLDER, type TeamGameEditor } from "@shared/team-game";

// The editor declares this many teams, so a mission's teams all exist back in the editor.
const EDITOR_TEAMS = 16;
const EDITOR_PORT = 8452;

// An editor session on a generated 8x8 canvas, so no map is downloaded. The editor then reopens
// the last mission or map project by itself.
export function editorScript(editor: TeamGameEditor, stamp = Math.floor(Date.now() / 1000)): string {
    const mission = editor === "mission";
    const lines = [
        "[game]",
        "{",
        `\tgametype=${TEAM_GAME_FOLDER};`,
        `\tmapname=Editor Flat 8x8 s${stamp};`,
        "\tinitblank=1;",
        `\tmapseed=${stamp % 1000000};`,
        "\tishost=1;",
        "\thostip=127.0.0.1;",
        `\thostport=${EDITOR_PORT};`,
        "\tmyplayername=Editor;",
        "\tstartpostype=2;",
        "\tnohelperais=1;",
        "\t[mapoptions]",
        "\t{",
        "\t\tblank_map_x=8;",
        "\t\tblank_map_y=8;",
        "\t\tblank_map_height=100;",
        "\t\tblank_map_color_r=110;",
        "\t\tblank_map_color_g=130;",
        "\t\tblank_map_color_b=90;",
        // What a BAR map has; the engine's blank-map defaults barely hold metal.
        "\t\tblank_map_maxmetal=2;",
        "\t\tblank_map_extractorradius=90;",
        "\t}",
        "\t[modoptions]",
        "\t{",
        "\t\tdeathmode=neverend;",
        "\t\teditor_sandbox=1;",
        "\t\tmapeditor=1;",
        ...(mission ? ["\t\tme_editor=1;", `\t\tme_hostport=${EDITOR_PORT};`] : []),
        "\t}",
        "\t[player0]",
        "\t{",
        "\t\tname=Editor;",
        "\t\tteam=0;",
        "\t}",
    ];
    for (let team = 0; team < EDITOR_TEAMS; team++) {
        lines.push(`\t[team${team}]`, "\t{", "\t\tteamleader=0;", `\t\tallyteam=${team};`, `\t\tside=${team === 0 ? "Armada" : "Cortex"};`, "\t}");
        lines.push(`\t[allyteam${team}]`, "\t{", "\t\tnumallies=0;");
        // A full-map start box, else the clicks land in one corner.
        if (team === 0) lines.push("\t\tstartrectleft=0;", "\t\tstartrecttop=0;", "\t\tstartrectright=1;", "\t\tstartrectbottom=1;");
        lines.push("\t}");
    }
    lines.push("}");

    return lines.join("\n") + "\n";
}
