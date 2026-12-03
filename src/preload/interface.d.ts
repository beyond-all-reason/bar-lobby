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
        transition?: TransitionProps;
        overflowY?: "scroll" | "hidden";
        devOnly?: boolean;
        redirect?: string;
        // Where Escape goes from this page instead of back through history. For pages that can be
        // opened from another section, where going back through history would leave the section.
        backTo?: string;
    }
}
