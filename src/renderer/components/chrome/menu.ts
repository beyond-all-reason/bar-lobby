// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// What the bottom bar offers, in order: the main menu, and the tabs each section shows on top of the bar. Entries
// point at the client's existing routes. A tab's route must exist; one the player may not see (development only)
// is left out by the bar.

export interface MenuTab {
    id: string;
    label: string;
    // A route, or "game-mode-selector" for the skirmish game mode picker, which is an overlay, not a page.
    to: string;
    // Other routes that light this tab, such as the pages a tab leads on to.
    also?: string[];
}

export interface MenuSection {
    id: "continue" | "play" | "load" | "watch" | "intel";
    label: string;
    // Where the entry leads. None: drawn but not yet available.
    to?: string;
    // The route prefixes that belong to this section, so the entry is lit there and its tabs are shown.
    owns: string[];
    tabs: MenuTab[];
}

export const MAIN_MENU: MenuSection[] = [
    { id: "continue", label: "Continue", owns: [], tabs: [] },
    {
        id: "play",
        label: "Play",
        // The home screen.
        to: "/play/menu",
        owns: ["/play"],
        tabs: [
            { id: "campaign", label: "Campaign", to: "/play/campaign", also: ["/play/campaigns", "/play/tutorials"] },
            { id: "skirmish", label: "Skirmish", to: "game-mode-selector" },
            { id: "matchmaking", label: "Matchmaking", to: "/play/matchmaking" },
            { id: "custom-lobbies", label: "Custom Lobbies", to: "/play/customLobbies" },
            { id: "scenarios", label: "Scenarios", to: "/play/scenarios" },
            // Not in the design's menu; kept so nothing the client offers today becomes unreachable.
            { id: "content-scenarios", label: "Content Scenarios", to: "/play/contentScenarios" },
            { id: "custom-campaigns", label: "Custom Campaigns", to: "/play/customCampaigns" },
            { id: "tournaments", label: "Tournaments", to: "/play/tournaments" },
        ],
    },
    { id: "load", label: "Load Game", owns: [], tabs: [] },
    { id: "watch", label: "Watch", to: "/watch/replays", owns: ["/watch"], tabs: [{ id: "replays", label: "Replays", to: "/watch/replays" }] },
    {
        id: "intel",
        label: "Intel",
        to: "/news/overview",
        owns: ["/news", "/library"],
        tabs: [
            { id: "news", label: "News", to: "/news/overview" },
            { id: "maps", label: "Maps", to: "/library/maps/maps", also: ["/library/maps"] },
            { id: "units", label: "Units", to: "/library/units" },
            { id: "guides", label: "Guides", to: "/library/guides" },
            { id: "commands", label: "Commands", to: "/library/commands" },
        ],
    },
];
