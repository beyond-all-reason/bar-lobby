// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { EngineAI } from "@main/content/engine/engine-version";
import type { GameAI } from "@main/content/game/game-version";
import type { MapData } from "@main/content/maps/map-data";
import {
    type Battle,
    type BattleOptions,
    type BattleWithMetadata,
    type Bot,
    GameModeID,
    isBot,
    isPlayer,
    isRaptor,
    isScavenger,
    isScavengerOrRaptor,
    type Player,
    StartPosType,
    type Team,
} from "@main/game/battle/battle-types";
import { eastVsWestStartBoxes, getCurrentStartBoxes as getCurrentStartBoxesFromOptions } from "@renderer/utils/battle-map-options";
import { deepToRaw } from "@renderer/utils/deep-toraw";
import { Faction } from "@shared/battle-types";
import type { StartBox } from "tachyon-protocol/types";
import { reactive, readonly, shallowReadonly, watch } from "vue";

let participantId = 0;

export function nextParticipantId(): string {
    return String(participantId++);
}

interface BattleLobby {
    isJoined: boolean;
    isLobbyOpened: boolean;
    isSelectingGameMode: boolean;
}

const state = reactive<Battle & BattleLobby>({
    isJoined: false,
    isLobbyOpened: false,
    isSelectingGameMode: false,
    title: "Battle",
    isOnline: false,
    battleOptions: {
        gameMode: {
            id: GameModeID.CLASSIC,
            options: {},
        },
        mapOptions: {
            startPosType: StartPosType.Boxes,
            startBoxesIndex: 0,
        },
        restrictions: [],
    },
    teams: [],
    spectators: [],
    started: false,
});

// Expose a shallow readonly view so top-level fields cannot be assigned outside battleActions while
// keeping nested BattleOptions and Team entries compatible with existing component props.
export const battleStore: Readonly<Battle & BattleLobby> = shallowReadonly(state);

// Automatically computing metadata for the battle
const _battleWithMetadataStore = reactive({} as BattleWithMetadata);
export const battleWithMetadataStore = readonly(_battleWithMetadataStore);
watch(
    state,
    (battle) => {
        Object.assign(_battleWithMetadataStore, battle);
        _battleWithMetadataStore.participants = battle.teams.flatMap((team) => team.participants);
        _battleWithMetadataStore.bots = _battleWithMetadataStore.participants.filter((participant) => "aiShortName" in participant);
        _battleWithMetadataStore.players = _battleWithMetadataStore.participants.filter((participant) => "user" in participant);
        if (battle.started && !_battleWithMetadataStore.startTime) _battleWithMetadataStore.startTime = new Date();
    },
    { deep: true }
);

export function battleSnapshot(): BattleWithMetadata {
    return deepToRaw(_battleWithMetadataStore);
}

function removeFromTeams(participant: Player | Bot) {
    state.teams = state.teams.map((team) => {
        return { participants: team.participants.filter((p) => p.id !== participant.id) };
    });
}

function removeFromSpectators(participant: Player) {
    const index = state.spectators.findIndex((p) => p.id === participant.id);
    if (index !== -1) state.spectators.splice(index, 1);
}

function getNumberOfTeams(): number {
    let numberOfTeams = 2;

    const map = state.battleOptions.map;

    if (!map) throw new Error("failed to access battle options map");

    if (state.battleOptions.mapOptions.startPosType === StartPosType.Boxes) {
        const startBoxIndex = state.battleOptions.mapOptions.startBoxesIndex;

        if (startBoxIndex != undefined && map.startboxesSet?.[startBoxIndex] != undefined) {
            const startBoxes = map.startboxesSet[startBoxIndex];
            numberOfTeams = startBoxes.startboxes.length;
        } else if (state.battleOptions.mapOptions.customStartBoxes) {
            numberOfTeams = state.battleOptions.mapOptions.customStartBoxes.length;
        }
    }

    if (state.battleOptions.mapOptions.startPosType in [StartPosType.Fixed, StartPosType.Random]) {
        if (!map.startPos || !map.startPos.team) throw new Error("failed to access team start position");

        const teamPreset = map.startPos.team[state.battleOptions.mapOptions.fixedPositionsIndex ?? 0];
        numberOfTeams = teamPreset.sides.length || 0;
    }

    return numberOfTeams;
}

export function getMaxPlayersPerTeam() {
    let maxPlayersPerTeam: number | null = null;

    const map = state.battleOptions.map;

    if (!map) throw new Error("failed to access battle options map");

    if (state.battleOptions.mapOptions.startPosType === StartPosType.Boxes) {
        const startBoxIndex = state.battleOptions.mapOptions.startBoxesIndex;

        if (startBoxIndex != undefined && map.startboxesSet?.[startBoxIndex] != undefined) {
            const startBoxes = map.startboxesSet[startBoxIndex];
            maxPlayersPerTeam = startBoxes.maxPlayersPerStartbox;
        } else if (state.battleOptions.mapOptions.customStartBoxes) {
            maxPlayersPerTeam = Math.round(map.playerCountMax / state.battleOptions.mapOptions.customStartBoxes.length);
        } else {
            maxPlayersPerTeam = 1;
        }
    }

    if (state.battleOptions.mapOptions.startPosType in [StartPosType.Fixed, StartPosType.Random]) {
        if (!map.startPos || !map.startPos.team) throw new Error("failed to access team start position");

        const teamPreset = map.startPos.team[state.battleOptions.mapOptions.fixedPositionsIndex ?? 0];
        maxPlayersPerTeam = teamPreset.playersPerTeam || 0;
    }

    return maxPlayersPerTeam || 0;
}

// Read-only: this runs inside render-time computeds, so it must never write back
// to mapOptions. Latching the battle into custom boxes for a map with no presets
// is the map watcher's job.
export function getCurrentStartBoxes(): Array<StartBox> {
    return getCurrentStartBoxesFromOptions(state.battleOptions.map, state.battleOptions.mapOptions);
}

function addCustomStartBox() {
    const customBoxes = state.battleOptions.mapOptions.customStartBoxes;

    if (customBoxes == undefined) return;

    if (customBoxes.length == 0) {
        // Add a default box with proper sizing at the top-left of the map
        const defaultBox = {
            top: 0.0,
            bottom: 1,
            left: 0.0,
            right: 0.25,
        };
        state.battleOptions.mapOptions.customStartBoxes = [...customBoxes, defaultBox];
    } else {
        const lastBox = customBoxes.at(-1);
        if (lastBox == undefined) return;
        state.battleOptions.mapOptions.customStartBoxes = [...customBoxes, lastBox];
    }
}

function removeCustomStartBox(boxId: number) {
    const customBoxes = state.battleOptions.mapOptions.customStartBoxes;

    if (customBoxes == undefined || customBoxes.length == 0) return;

    if (customBoxes[boxId]) {
        const mapOptions = state.battleOptions.mapOptions;
        mapOptions.customStartBoxes = customBoxes.filter((_, index) => index !== boxId);
        mapOptions.customStartBoxShapes = mapOptions.customStartBoxShapes?.filter((_, index) => index !== boxId);
    }
}

function addTeam() {
    state.teams.push({ participants: [] } as Team);
    addCustomStartBox();
}

function removeTeam(teamId: number) {
    if (!state.teams[teamId]) {
        console.error(`Trying to remove team with teamId=${teamId}`, "Teams:", state.teams);
        return;
    }

    const players = state.teams[teamId].participants.filter(isPlayer);
    const bots = state.teams[teamId].participants.filter((p) => isBot(p) && !isScavenger(p) && !isRaptor(p));
    const scavengersOrRaptors = state.teams[teamId].participants.filter(isScavengerOrRaptor);

    state.teams.splice(teamId, 1);

    const maxPlayersPerTeam = getMaxPlayersPerTeam();

    //  first handle scavs/raptors to ensure they are alone in the last team
    if (scavengersOrRaptors.length > 0) {
        const lastTeam = state.teams.at(-1);
        if (lastTeam && lastTeam.participants.length > 0) {
            players.push(...lastTeam.participants.filter(isPlayer));
            bots.push(...lastTeam.participants.filter(isBot));
            lastTeam.participants = [...scavengersOrRaptors.splice(0)];
        }
    }

    // then handle all players to not force spec when bots can be removed
    for (const team of state.teams.values()) {
        if (team.participants.filter(isScavengerOrRaptor).length > 0) continue;

        if (team.participants.length < maxPlayersPerTeam) {
            const numberOfPlayersToAdd = maxPlayersPerTeam - team.participants.length;
            team.participants.push(...players.splice(0, numberOfPlayersToAdd));
        }
    }

    // finally handle regular bots the same as players
    for (const team of state.teams.values()) {
        if (team.participants.filter(isScavengerOrRaptor).length > 0) continue;

        if (team.participants.length < maxPlayersPerTeam) {
            const numberOfBotsToAdd = maxPlayersPerTeam - team.participants.length;
            team.participants.push(...bots.splice(0, numberOfBotsToAdd));
        }
    }

    // force spec or remove bots if any are left
    const extraParticipants = [...players, ...bots, ...scavengersOrRaptors];
    if (extraParticipants.length > 0) {
        extraParticipants.forEach((participant) => (isPlayer(participant) ? movePlayerToSpectators(participant) : removeBot(participant)));
    }

    removeCustomStartBox(teamId);
}

function addBot(ai: EngineAI | GameAI, teamId: string) {
    if (!state.me) throw new Error("failed to access current player");

    const bot: Bot = {
        id: nextParticipantId(),
        name: ai.name,
        aiOptions: {},
        aiShortName: ai.shortName,
        host: state.me.id,
    };
    if (!isScavengerOrRaptor(bot)) bot.faction = Faction.Armada;
    state.teams[teamId].participants.push(bot);
}

function removeBot(bot: Bot) {
    removeFromTeams(bot);
}

function duplicateBot(bot: Bot, teamId: string) {
    const newBot = {
        ...bot,
        id: nextParticipantId(),
    };
    state.teams[teamId].participants.push(newBot);
}

function findBot(bot: Bot) {
    return state.teams.flatMap((team) => team.participants).find((participant): participant is Bot => isBot(participant) && participant.id === bot.id);
}

function updateBotOptions(bot: Bot, options: Record<string, unknown>): boolean {
    const foundBot = findBot(bot);
    if (!foundBot) {
        return false;
    }

    foundBot.aiOptions = options;
    return true;
}

function updateBotFaction(bot: Bot, faction: Faction) {
    const foundBot = findBot(bot);
    if (foundBot) foundBot.faction = faction;
}

function movePlayerToTeam(player: Player, teamId: string) {
    removeFromTeams(player);
    removeFromSpectators(player);
    if (!state.teams[teamId]) addTeam();
    state.teams[teamId].participants.push(player);
}

function movePlayerToSpectators(player: Player) {
    removeFromTeams(player);
    removeFromSpectators(player);
    state.spectators.push(player);
}

function moveBotToTeam(bot: Bot, teamId: string) {
    removeFromTeams(bot);
    if (!state.teams[teamId]) addTeam();
    state.teams[teamId].participants.push(bot);
}

function updateTeams() {
    if (!state.battleOptions.map) return;
    const numberOfTeams = getNumberOfTeams();

    // Adjust number of teams
    if (state.teams.length < numberOfTeams) {
        while (state.teams.length < numberOfTeams) state.teams.push({ participants: [] });
    } else if (state.teams.length > numberOfTeams) {
        for (let i = state.teams.length - 1; i + 1 > numberOfTeams; i--) removeTeam(i);
    }

    // Adjust number of participants per team
    const maxPartipantsPerTeam = getMaxPlayersPerTeam();
    const extraParticipants: Array<Player | Bot> = [];
    for (const team of state.teams.values()) {
        if (team.participants.filter(isScavengerOrRaptor).length > 0) continue;

        if (team.participants.length > maxPartipantsPerTeam) {
            extraParticipants.push(...team.participants.splice(maxPartipantsPerTeam));
        } else {
            team.participants.push(...extraParticipants.splice(0, maxPartipantsPerTeam - team.participants.length));
        }
    }
}

function removeCoopAIs() {
    for (const team of state.teams) team.participants.forEach((p) => isBot(p) && (isScavenger(p) || isRaptor(p)) && removeBot(p));
}

function addCoopAI(ai?: EngineAI | GameAI) {
    removeCoopAIs();

    if (ai) addBot(ai, "1");

    for (const participant of state.teams[1].participants) {
        if (isPlayer(participant)) {
            if (state.teams[0].participants.length < getMaxPlayersPerTeam()) {
                movePlayerToTeam(participant, "0");
            } else {
                movePlayerToSpectators(participant);
            }
        } else if (isBot(participant)) {
            if (isRaptor(participant) || isScavenger(participant)) continue;

            if (state.teams[0].participants.length < getMaxPlayersPerTeam()) {
                moveBotToTeam(participant, "0");
            } else {
                removeBot(participant);
            }
        }
    }
}

// Keep team counts and start-box defaults aligned whenever map or mapOptions change.
watch(
    () => state.battleOptions.mapOptions,
    () => {
        updateTeams();
    },
    { deep: true }
);

watch(
    () => state.battleOptions.map,
    () => {
        const map = state.battleOptions.map;
        const mapOptions = state.battleOptions.mapOptions;

        mapOptions.startPosType = StartPosType.Boxes;

        if (map && !map.startboxesSet?.length) {
            mapOptions.customStartBoxes = eastVsWestStartBoxes();
            mapOptions.startBoxesIndex = undefined;
        } else {
            mapOptions.startBoxesIndex = 0;
        }

        if (state.me) state.me.contentSyncState.map = map?.isInstalled ? 1 : 0;
        updateTeams();
    },
    { deep: true }
);

export const battleActions = {
    movePlayerToTeam,
    movePlayerToSpectators,
    moveBotToTeam,
    addTeam,
    removeTeam,
    addBot,
    removeBot,
    duplicateBot,
    updateBotOptions,
    updateBotFaction,
    updateTeams,
    removeCoopAIs,
    addCoopAI,
    replaceBattle(battle: Battle) {
        Object.assign(state, battle);
    },
    setJoined(isJoined: boolean) {
        state.isJoined = isJoined;
    },
    setLobbyOpened(isLobbyOpened: boolean) {
        state.isLobbyOpened = isLobbyOpened;
    },
    setSelectingGameMode(isSelectingGameMode: boolean) {
        state.isSelectingGameMode = isSelectingGameMode;
    },
    setEngineVersion(engineVersion: string) {
        state.battleOptions.engineVersion = engineVersion;
    },
    setGameVersion(gameVersion: string) {
        state.battleOptions.gameVersion = gameVersion;
    },
    setMap(map?: MapData) {
        state.battleOptions.map = map;
    },
    setMapOptions(mapOptions: BattleOptions["mapOptions"]) {
        state.battleOptions.mapOptions = mapOptions;
    },
    setGameModeOptions(options: Record<string, unknown>) {
        state.battleOptions.gameMode.options = options;
    },
    applyGameMode(title: string, gameModeId: GameModeID) {
        state.title = title;
        state.battleOptions = {
            ...state.battleOptions,
            gameMode: {
                id: gameModeId,
                options: {},
            },
            mapOptions: {
                startPosType: StartPosType.Boxes,
                startBoxesIndex: 0,
            },
            restrictions: [],
        };
    },
};
