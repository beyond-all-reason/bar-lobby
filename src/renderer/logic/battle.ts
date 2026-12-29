// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { EngineAI, EngineVersion } from "@main/content/engine/engine-version";
import type { GameAI, GameVersion } from "@main/content/game/game-version";
import type { MapData } from "@main/content/maps/map-data";
import { type Battle, type BattleOptions, type Bot, GameModeID, type Player, StartPosType } from "@main/game/battle/battle-types";
import { t, type TranslationKey } from "@renderer/i18n";
import { startBattle as startGame } from "@renderer/logic/game";
import { getRandomMap } from "@renderer/logic/maps";
import { ui } from "@renderer/logic/ui";
import { battleActions, battleSnapshot, battleStore, battleWithMetadataStore, getCurrentStartBoxes, getMaxPlayersPerTeam, nextParticipantId } from "@renderer/store/battle.store";
import { enginesStore } from "@renderer/store/engine.store";
import { gameStore } from "@renderer/store/game.store";
import { me, meActions } from "@renderer/store/me.store";
import type { Faction } from "@shared/battle-types";
import { watch } from "vue";

let isInitialized = false;

const gameModeKeys: Record<GameModeID, TranslationKey> = {
    [GameModeID.CLASSIC]: "lobby.components.battle.gameModeComponent.gameModeClassic",
    [GameModeID.FFA]: "lobby.components.battle.gameModeComponent.gameModeFFA",
    [GameModeID.RAPTORS]: "lobby.components.battle.gameModeComponent.gameModeRaptors",
    [GameModeID.SCAVENGERS]: "lobby.components.battle.gameModeComponent.gameModeScavengers",
    [GameModeID.SKIRMISH]: "lobby.components.battle.gameModeComponent.gameModeSkirmish",
};

// Call wherever the name is displayed rather than storing the result, so it follows locale changes.
export function getTranslatedGameMode(gameMode: GameModeID): string {
    return t(gameModeKeys[gameMode] ?? "lobby.components.battle.gameModeComponent.gameModeUnknown");
}

function defaultBattle(engine?: EngineVersion, game?: GameVersion, map?: MapData, isOnline?: boolean): Battle {
    const battle: Battle = {
        title: t("lobby.components.battle.offlineBattleComponent.offlineBattle"),
        isOnline: !!isOnline,
        battleOptions: {
            engineVersion: engine?.id || enginesStore.selectedEngineVersion?.id,
            gameVersion: game?.gameVersion || gameStore.selectedGameVersion?.gameVersion,
            gameMode: {
                id: GameModeID.CLASSIC,
                options: game?.luaOptionSections || {},
            },
            map,
            mapOptions: {
                startPosType: StartPosType.Boxes,
                startBoxesIndex: 0,
            },
            restrictions: [],
        },
        teams: [{ participants: [] }, { participants: [] }],
        spectators: [],
        started: false,
    };

    const mePlayer: Player = {
        id: nextParticipantId(),
        user: me,
        name: me.username,
        contentSyncState: {
            engine: 1,
            game: 1,
            map: map?.isInstalled ? 1 : 0,
        },
        inGame: false,
    };

    battle.me = mePlayer;
    battle.teams[0].participants.push(mePlayer);

    return battle;
}

function resetToDefaultBattle(engine?: EngineVersion, game?: GameVersion, map?: MapData, isOnline?: boolean) {
    battleActions.replaceBattle(defaultBattle(engine, game, map, isOnline));
}

function leaveBattle() {
    battleActions.setJoined(false);
    resetToDefaultBattle();
}

function updateBotOptions(bot: Bot, options: Record<string, unknown>) {
    if (!battleActions.updateBotOptions(bot, options)) {
        ui.botOptionsNotApplied();
    }
}

async function startBattle() {
    if (!battleStore.battleOptions.engineVersion || !battleStore.battleOptions.gameVersion) {
        ui.battleContentRequired();
        return;
    }
    await startGame(battleSnapshot());
}

function addCoopAI(coopAI: "RaptorsAI" | "ScavengersAI") {
    if (!gameStore.selectedGameVersion) return;

    const ai = gameStore.selectedGameVersion.ais.find((candidate) => candidate.shortName === coopAI);
    battleActions.addCoopAI(ai);
}

async function loadGameMode(gameMode: GameModeID) {
    if (!battleStore.battleOptions.engineVersion) {
        const engineVersion = enginesStore.selectedEngineVersion;
        if (!engineVersion) {
            ui.battleContentRequired();
            return;
        }

        battleActions.setEngineVersion(engineVersion.id);
    }
    if (!battleStore.battleOptions.gameVersion) {
        if (!gameStore.selectedGameVersion) {
            ui.battleContentRequired();
            return;
        }

        battleActions.setGameVersion(gameStore.selectedGameVersion.gameVersion);
    }
    if (!battleStore.battleOptions.map) {
        const randomMap = await getRandomMap();
        battleActions.setMap(randomMap);
    }

    switch (gameMode) {
        case GameModeID.CLASSIC:
            battleActions.removeCoopAIs();
            battleActions.applyGameMode(getTranslatedGameMode(GameModeID.CLASSIC), GameModeID.CLASSIC);
            break;
        case GameModeID.RAPTORS:
            addCoopAI("RaptorsAI");
            battleActions.applyGameMode(getTranslatedGameMode(GameModeID.RAPTORS), GameModeID.RAPTORS);
            break;
        case GameModeID.SCAVENGERS:
            addCoopAI("ScavengersAI");
            battleActions.applyGameMode(getTranslatedGameMode(GameModeID.SCAVENGERS), GameModeID.SCAVENGERS);
            break;
        case GameModeID.FFA:
            battleActions.removeCoopAIs();
            battleActions.applyGameMode(getTranslatedGameMode(GameModeID.FFA), GameModeID.FFA);
            break;
        default:
            console.error("Unknown game mode", gameMode);
    }
}

// Needs game files to exist.
export function initBattleLogic() {
    if (isInitialized) {
        console.warn("Battle logic is already initialized. Skipping initialization.");
        return;
    }

    // Automatically compute my battle status given the changes in the battle
    watch(
        battleWithMetadataStore,
        (battle) => {
            if (battle.spectators.find((spectator) => spectator.user.userId === me.userId)) {
                meActions.setBattleRoomState({ isSpectator: true, isReady: true });
                meActions.clearBattleTeam();
            } else {
                meActions.setBattleRoomState({ isSpectator: false });
                battle.teams.forEach((team, teamId) => {
                    if (
                        team.participants.find((participant) => {
                            return participant && "user" in participant && participant.user.userId === me.userId;
                        })
                    ) {
                        meActions.setBattleRoomState({ teamId });
                    }
                });
            }
        },
        { deep: true }
    );

    watch(
        () => enginesStore.selectedEngineVersion,
        () => {
            const engineVersion = enginesStore.selectedEngineVersion;
            if (!engineVersion) return;

            battleActions.setEngineVersion(engineVersion.id);
        }
    );

    watch(
        () => gameStore.selectedGameVersion,
        (gameVersion) => {
            if (!gameVersion) return;

            battleActions.setGameVersion(gameVersion.gameVersion);
        }
    );

    resetToDefaultBattle();
    isInitialized = true;
}

export const battleLogic = {
    movePlayerToTeam: (player: Player, teamId: string) => battleActions.movePlayerToTeam(player, teamId),
    movePlayerToSpectators: (player: Player) => battleActions.movePlayerToSpectators(player),
    moveBotToTeam: (bot: Bot, teamId: string) => battleActions.moveBotToTeam(bot, teamId),
    addTeam: () => battleActions.addTeam(),
    removeTeam: (teamId: number) => battleActions.removeTeam(teamId),
    addBot: (ai: EngineAI | GameAI, teamId: string) => battleActions.addBot(ai, teamId),
    removeBot: (bot: Bot) => battleActions.removeBot(bot),
    duplicateBot: (bot: Bot, teamId: string) => battleActions.duplicateBot(bot, teamId),
    updateBotOptions,
    updateBotFaction: (bot: Bot, faction: Faction) => battleActions.updateBotFaction(bot, faction),
    startBattle,
    updateTeams: () => battleActions.updateTeams(),
    resetToDefaultBattle,
    leaveLobby: leaveBattle,
    loadGameMode,
    getMaxPlayersPerTeam: () => getMaxPlayersPerTeam(),
    getCurrentStartBoxes: () => getCurrentStartBoxes(),
    setLobbyOpened: (isLobbyOpened: boolean) => battleActions.setLobbyOpened(isLobbyOpened),
    setSelectingGameMode: (isSelectingGameMode: boolean) => battleActions.setSelectingGameMode(isSelectingGameMode),
    setMap: (map?: MapData) => battleActions.setMap(map),
    setMapOptions: (mapOptions: BattleOptions["mapOptions"]) => battleActions.setMapOptions(mapOptions),
    setGameModeOptions: (options: Record<string, unknown>) => battleActions.setGameModeOptions(options),
};
