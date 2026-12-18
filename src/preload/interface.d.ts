// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type {
    AuthApi,
    AutoUpdaterApi,
    BarNavigationApi,
    ContentApi,
    EngineApi,
    GameApi,
    InfoApi,
    LegalApi,
    LogApi,
    MainWindowApi,
    MapsApi,
    MiscApi,
    ReplaysApi,
    SettingsApi,
    SingleplayerApi,
    EngineSettingsApi,
    CustomLobbiesApi,
    ConfigApi,
    ShellApi,
    SteamApi,
    TeamGameApi,
    TachyonApi,
    PathsApi,
} from "@preload/preload";
import type { TransitionProps } from "vue";

declare global {
    interface Window {
        info: InfoApi;
        shell: ShellApi;
        mainWindow: MainWindowApi;
        replays: ReplaysApi;
        auth: AuthApi;
        settings: SettingsApi;
        customLobbies: CustomLobbiesApi;
        config: ConfigApi;
        content: ContentApi;
        engine: EngineApi;
        game: GameApi;
        maps: MapsApi;
        misc: MiscApi;
        singleplayer: SingleplayerApi;
        engineSettings: EngineSettingsApi;
        steam: SteamApi;
        tachyon: TachyonApi;
        teamGame: TeamGameApi;
        legal: LegalApi;
        log: LogApi;
        autoUpdater: AutoUpdaterApi;
        barNavigation: BarNavigationApi;
        notifications: NotificationsApi;
        paths: PathsApi;
    }
}

declare module "vue-router" {
    interface RouteMeta {
        title?: string;
        order?: number;
        onlineOnly?: boolean;
        hide?: boolean;
        empty?: boolean;
        blurBg?: boolean;
        // Where the scene behind the route is. Not given: the landing shot of the body the scene is at now. "home":
        // the landing shot of the home body. "campaign": the campaign flow places the scene itself.
        scene?: "home" | "campaign";
        // The route draws its own way out, so the bottom bar is not shown.
        hideBottomBar?: boolean;
        transition?: TransitionProps;
        overflowY?: "scroll" | "hidden";
        devOnly?: boolean;
        redirect?: string;
    }
}
