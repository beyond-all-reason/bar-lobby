// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { computed, type DeepReadonly, watch } from "vue";
import type { IpcResult } from "@shared/ipc-result";
import { singleplayerApi } from "@renderer/api/singleplayer";
import { fromMain } from "@renderer/logic/from-main";
import type { TranslationKey } from "@renderer/i18n";
import { editionLogic } from "@renderer/logic/edition";
import { installedEngineVersions } from "@renderer/store/engine.store";
import { gameStore } from "@renderer/store/game.store";
import { infosStore } from "@renderer/store/infos.store";
import { me } from "@renderer/store/me.store";
import { settingsStore } from "@renderer/store/settings.store";
import { singleplayerStore, singleplayerActions } from "@renderer/store/singleplayer.store";
import { CampaignState, campaignState as stateOf, campaignVariables, hasWon, ItemProgress, MissionOutcome } from "@shared/content/campaign-progress";
import { chosenDifficulty, ReportedResult, SaveCompatibility, saveCompatibility, SaveFailure, saveKey, SaveVariables, SaveVariableValue, SingleplayerSave } from "@shared/content/save";
import { describeCompatibility, isCompatible } from "@shared/content/compatibility";
import type { MissionEnded } from "@shared/content/mission-result";
import { FALLBACK_LOCALE, type LanguageTables, resolveContentText } from "@shared/content/content-text";
import { type Compatibility, DEV_COMPATIBILITY, DIFFICULTIES, type Difficulty, type ItemCompatibility } from "@shared/content/schema/common";
import type {
    ChosenVersions,
    ContentSource,
    ItemDifficulties,
    SingleplayerCampaign,
    SingleplayerItemRef,
    SingleplayerKind,
    SingleplayerLaunchFailure,
    SingleplayerLoadFailure,
    SingleplayerMission,
    SingleplayerScenario,
} from "@shared/content/singleplayer";
import type { SuspendedMission, SuspendedUnusable } from "@shared/content/suspended-mission";

let isInitialized = false;

// Changes to the store's saves apply one at a time, in the order they arrive. A load holds back whatever
// arrives while it waits for main, so its copy of the saves can't overwrite a change made since.
let savesQueue: Promise<unknown> = Promise.resolve();

function inOrder<T>(task: () => T | Promise<T>): Promise<T> {
    const run = savesQueue.then(task);
    savesQueue = run.catch(() => {});

    return run;
}

// Keeps the store's saves current with every change main makes to them, not only the ones asked for here.
export function initSingleplayerLogic() {
    if (isInitialized) {
        return;
    }

    singleplayerApi.onSaveChanged(({ item, save }) => inOrder(() => singleplayerActions.saveChanged(saveKey(item.kind, item), save)));
    singleplayerApi.onSuspendedChanged(({ item, suspended }) => singleplayerActions.suspendedChanged(saveKey(item.kind, item), suspended));
    singleplayerApi.onMissionEnded(missionEnded);
    logUnplayable();
    isInitialized = true;
}

// A scenario or tutorial, by what its save is kept under.
type ItemRef = SingleplayerItemRef & { kind: "scenario" | "tutorial" };

// Keyed on every reason main can give for failing a load, so a new one does not compile until it has wording.
const contentLoadFailureKeys: Record<SingleplayerLoadFailure, TranslationKey> = {
    load_failed: "lobby.logic.singleplayer.contentLoadFailures.loadFailed",
};

const savesLoadFailureKeys: Record<SingleplayerLoadFailure, TranslationKey> = {
    load_failed: "lobby.logic.singleplayer.savesLoadFailures.loadFailed",
};

// Keyed on every reason main can give for not changing a save, so a new one does not compile until it has wording.
const saveFailureKeys: Record<SaveFailure, TranslationKey> = {
    save_unusable: "lobby.logic.singleplayer.saveFailures.saveUnusable",
    save_version_older: "lobby.logic.singleplayer.saveFailures.saveVersionOlder",
    save_version_newer: "lobby.logic.singleplayer.saveFailures.saveVersionNewer",
    invalid_result: "lobby.logic.singleplayer.saveFailures.invalidResult",
    invalid_difficulty: "lobby.logic.singleplayer.saveFailures.invalidDifficulty",
    unknown_item: "lobby.logic.singleplayer.saveFailures.unknownItem",
    save_failed: "lobby.logic.singleplayer.saveFailures.saveFailed",
};

// Keyed on every reason main can give for not launching, so a new one does not compile until it has wording.
const launchFailureKeys: Record<SingleplayerLaunchFailure, TranslationKey> = {
    unknown_item: "lobby.logic.singleplayer.launchFailures.unknownItem",
    no_archive: "lobby.logic.singleplayer.launchFailures.noArchive",
    no_engine_and_game: "lobby.logic.singleplayer.launchFailures.noEngineAndGame",
    map_unavailable: "lobby.logic.singleplayer.launchFailures.mapUnavailable",
    save_unusable: "lobby.logic.singleplayer.launchFailures.saveUnusable",
    save_version_older: "lobby.logic.singleplayer.launchFailures.saveVersionOlder",
    save_version_newer: "lobby.logic.singleplayer.launchFailures.saveVersionNewer",
    suspended_missing: "lobby.logic.singleplayer.launchFailures.suspendedMissing",
    suspended_unusable: "lobby.logic.singleplayer.launchFailures.suspendedUnusable",
    launch_failed: "lobby.logic.singleplayer.launchFailures.launchFailed",
};

// Keyed on every reason a suspended mission can't be continued, so a new one does not compile until it has wording.
const suspendedUnusableKeys: Record<SuspendedUnusable, TranslationKey> = {
    engine_unavailable: "lobby.singleplayer.content.suspended.unusable.engineUnavailable",
    game_unavailable: "lobby.singleplayer.content.suspended.unusable.gameUnavailable",
    archive_changed: "lobby.singleplayer.content.suspended.unusable.archiveChanged",
    save_version_changed: "lobby.singleplayer.content.suspended.unusable.saveVersionChanged",
    mission_unavailable: "lobby.singleplayer.content.suspended.unusable.missionUnavailable",
};

// Counts content loads, so only the latest one started sets the store's content; an earlier one that
// finishes after it would otherwise put back older content.
let latestLoad = 0;

// Whether every save was read and can be used. Main writes every change to them, and the store already has each one
// it returned, so these needn't be read again.
const savesSound = () => singleplayerStore.savesLoaded && !singleplayerStore.savesLoadError && singleplayerStore.unusableSaves.size === 0;

// Rescans the content roots, so content added since the last load shows up. Saves are read the first time, and
// again while there is something wrong with them.
async function loadContent() {
    const load = ++latestLoad;
    singleplayerActions.loading();
    const [listed] = await Promise.all([fromMain(() => singleplayerApi.list(), contentLoadFailureKeys, "load_failed"), loadSaves()]);
    if (load !== latestLoad) {
        return;
    }
    if ("reason" in listed) {
        singleplayerActions.failed(listed.reason);
    } else {
        singleplayerActions.loaded(listed.data);
    }
    await loadSuspended();
}

// Loads again what the last load couldn't: the content, or saves that weren't read or couldn't be used.
async function loadWhatFailed() {
    if (singleplayerStore.isLoading) {
        return;
    }
    if (!singleplayerStore.content || singleplayerStore.loadError) {
        await loadContent();
    } else {
        await loadSaves();
    }
}

// Read again on every content load, after it: whether one can be continued depends on the content and the
// installed engines and games. One that can't be read is as if there were none, so a failure only goes to the log.
async function loadSuspended() {
    const read = await fromMain(() => singleplayerApi.getSuspended(), savesLoadFailureKeys, "load_failed");
    if ("data" in read) {
        singleplayerActions.suspendedLoaded(read.data);
    }
}

// Reads the saves unless they were all read and can be used: a file that couldn't be read may only have been held by
// another program. A failure is kept apart from the content's own, so the content still shows.
function loadSaves() {
    return inOrder(async () => {
        // Asked here, as a load queued behind another that succeeded has nothing left to do.
        if (savesSound()) {
            return;
        }
        const read = await fromMain(() => singleplayerApi.getSaves(), savesLoadFailureKeys, "load_failed");
        if ("reason" in read) {
            singleplayerActions.savesLoadFailed(read.reason);
        } else {
            singleplayerActions.savesLoaded(read.data);
        }
    });
}

// Why the last content load failed, if it did, as the message to show.
function loadErrorOf(): TranslationKey | undefined {
    return singleplayerStore.loadError && contentLoadFailureKeys[singleplayerStore.loadError];
}

// Why the saves couldn't be read, if they couldn't, as the message to show.
function savesLoadErrorOf(): TranslationKey | undefined {
    return singleplayerStore.savesLoadError && savesLoadFailureKeys[singleplayerStore.savesLoadError];
}

const noProgress: ItemProgress = { plays: {} };

function saveOf(kind: SingleplayerKind, ref: SingleplayerItemRef) {
    return singleplayerStore.saves.get(saveKey(kind, ref));
}

// Whether the item has a save that can't be used, such as a damaged file. Main refuses every result for it
// until it is deleted.
function saveUnusable(kind: SingleplayerKind, ref: SingleplayerItemRef) {
    return singleplayerStore.unusableSaves.has(saveKey(kind, ref));
}

// Whether main refused the last result for the item because its save is from a newer version of the content.
// Deleting the save is how the player gets to play the installed version. Launching checks the save first, so a
// mission isn't played only for its result to be refused.
function refusedAsNewer(kind: SingleplayerKind, ref: SingleplayerItemRef) {
    return singleplayerStore.saveErrors.get(saveKey(kind, ref)) === "save_version_newer";
}

// Whether the campaign's save, if it has one, can be used: whether it can be read at all, and was started
// under the campaign's current saveVersion.
function campaignSaveStatus(campaign: SingleplayerCampaign): SaveCompatibility | "unusable" {
    if (saveUnusable("campaign", campaign)) {
        return "unusable";
    }
    const save = saveOf("campaign", campaign);

    return save ? saveCompatibility(save, campaign.config.saveVersion) : "compatible";
}

const campaignSaveProblemKeys: Record<Exclude<ReturnType<typeof campaignSaveStatus>, "compatible">, TranslationKey> = {
    older: "lobby.singleplayer.content.saveFromOlderVersion",
    newer: "lobby.singleplayer.content.saveFromNewerVersion",
    unusable: "lobby.singleplayer.content.campaignSaveUnusable",
};

// Why the campaign can't be played with the save it has, if it can't, as the message to show.
function campaignSaveProblem(campaign: SingleplayerCampaign): TranslationKey | undefined {
    const status = campaignSaveStatus(campaign);

    return status === "compatible" ? undefined : campaignSaveProblemKeys[status];
}

// The same for any item. A scenario or tutorial has no save version, so its save is only one that can't be read.
function saveProblem(item: SingleplayerCampaign | SingleplayerScenario): TranslationKey | undefined {
    if (item.kind === "campaign") {
        return campaignSaveProblem(item);
    }
    if (!saveUnusable(item.kind, item)) {
        return undefined;
    }

    return item.kind === "tutorial" ? "lobby.singleplayer.content.tutorialSaveUnusable" : "lobby.singleplayer.content.scenarioSaveUnusable";
}

// A save that can't be used counts as no progress until the player starts over.
function campaignProgress(campaign: SingleplayerCampaign): ItemProgress {
    return (campaignSaveStatus(campaign) === "compatible" && saveOf("campaign", campaign)) || noProgress;
}

function campaignState(campaign: SingleplayerCampaign): CampaignState {
    return stateOf(campaign.config, campaignProgress(campaign));
}

// Whether the campaign has progress of its own, which it has from its first briefing on, before any mission is played.
function campaignStarted(campaign: SingleplayerCampaign) {
    return campaignSaveStatus(campaign) === "compatible" && !!saveOf("campaign", campaign);
}

function campaignCompleted(campaign: SingleplayerCampaign) {
    return campaignState(campaign).finished;
}

// What the campaign's missions have reported so far, which each of its missions is launched with.
function variablesOf(campaign: SingleplayerCampaign): Record<string, SaveVariableValue> {
    return campaignVariables(campaignProgress(campaign));
}

// Keyed on every difficulty, so a new one does not compile until it has a name.
// Difficulties from Mission API are keyed with initial capitals
const difficultyKeys: Record<Difficulty, TranslationKey> = {
    Story: "lobby.singleplayer.content.difficulties.story",
    Easy: "lobby.singleplayer.content.difficulties.easy",
    Medium: "lobby.singleplayer.content.difficulties.medium",
    Hard: "lobby.singleplayer.content.difficulties.hard",
};

function difficultyName(difficulty: Difficulty): TranslationKey {
    return difficultyKeys[difficulty];
}

// The difficulties an item offers, easiest first, whatever order its content lists them in.
function offeredDifficulties(item: ItemDifficulties): Difficulty[] {
    return DIFFICULTIES.filter((difficulty) => item.difficulties.includes(difficulty));
}

/**
 * The difficulty the campaign's missions are played at: the one the player chose, or the campaign's default
 * until they choose. A save that can't be used counts as no choice, as it counts as no progress.
 */
function campaignDifficulty(campaign: SingleplayerCampaign): Difficulty {
    const usable = campaignSaveStatus(campaign) === "compatible";

    return chosenDifficulty(usable ? saveOf("campaign", campaign) : undefined, campaign);
}

// The difficulty a scenario or tutorial is played at: the one the player chose, or its default until they choose.
function itemDifficulty(item: ItemRef & ItemDifficulties): Difficulty {
    return chosenDifficulty(saveOf(item.kind, item), item);
}

// A scenario or tutorial is completed once it has been won.
function itemCompleted(item: ItemRef) {
    return hasWon((saveOf(item.kind, item) ?? noProgress).plays, item.id);
}

// Why the last change asked for to the item's save failed, if it did, as the message to show.
function saveErrorOf(kind: SingleplayerKind, ref: SingleplayerItemRef): TranslationKey | undefined {
    const reason = singleplayerStore.saveErrors.get(saveKey(kind, ref));

    return reason && saveFailureKeys[reason];
}

function tutorialsOf(source: ContentSource, rootId: string) {
    return (singleplayerStore.content?.tutorials ?? []).filter((tutorial) => tutorial.source === source && tutorial.rootId === rootId);
}

// The tutorials of one root count as one group, completed once every tutorial in it has been won.
function tutorialsCompleted(source: ContentSource, rootId: string) {
    const tutorials = tutorialsOf(source, rootId);

    return tutorials.length > 0 && tutorials.every(itemCompleted);
}

// Asks main to change a save and keeps the save main wrote. Gives the message to show, with the reason in the
// store, if it wasn't changed. A save main found it can't use is marked as such instead, as starting over is the only way past it.
async function changeSave(kind: SingleplayerKind, ref: SingleplayerItemRef, call: () => Promise<IpcResult<SingleplayerSave>>): Promise<TranslationKey | undefined> {
    const saved = await fromMain<SingleplayerSave, SaveFailure>(call, saveFailureKeys, "save_failed");
    if ("reason" in saved) {
        if (saved.reason === "save_unusable") {
            singleplayerActions.saveUnusable(saveKey(kind, ref));
        } else {
            singleplayerActions.saveFailed(saveKey(kind, ref), saved.reason);
        }
        return saveFailureKeys[saved.reason];
    }
    await inOrder(() => singleplayerActions.saveStored(saveKey(kind, ref), saved.data));
    return undefined;
}

/** A result that couldn't be saved: why, as the message to show, and what it takes to save it again. */
export interface UnsavedResult {
    kind: SingleplayerKind;
    ref: SingleplayerItemRef;
    result: ReportedResult;
    error: TranslationKey;
}

async function saveResult(kind: SingleplayerKind, ref: SingleplayerItemRef, result: ReportedResult): Promise<UnsavedResult | undefined> {
    const error = await changeSave(kind, ref, () => singleplayerApi.recordResult(kind, ref, result));

    return error && { kind, ref, result, error };
}

// Gives the result back, with why, if it still couldn't be saved.
function saveResultAgain({ kind, ref, result }: UnsavedResult) {
    return saveResult(kind, ref, result);
}

// Starts the campaign's progress with nothing played yet. A save it already has, usable or not, is left alone.
async function startCampaign(campaign: SingleplayerCampaign) {
    if (campaignStarted(campaign) || campaignSaveStatus(campaign) !== "compatible") {
        return;
    }
    await changeSave("campaign", campaign, () => singleplayerApi.startSave("campaign", campaign));
}

// Saves the difficulty the player chose for a campaign, scenario or tutorial, creating its save if it has none.
async function setDifficulty(kind: SingleplayerKind, item: SingleplayerItemRef, difficulty: Difficulty) {
    await changeSave(kind, item, () => singleplayerApi.setDifficulty(kind, item, difficulty));
}

/**
 * Records the result of a played campaign mission, with the variables the mission reported. The pass and fail
 * buttons call this; the result of a game that was played is recorded by missionEnded. `finishedNow` is true
 * when this result is the one that finished the campaign. A result that couldn't be saved leaves the state as
 * it was, and is given back as `unsaved`.
 */
async function recordCampaignResult(
    campaign: SingleplayerCampaign,
    missionId: string,
    outcome: MissionOutcome,
    variables?: SaveVariables
): Promise<{ state: CampaignState; finishedNow: boolean; unsaved?: UnsavedResult }> {
    const wasFinished = campaignCompleted(campaign);
    const unsaved = await saveResult("campaign", campaign, variables ? { missionId, outcome, variables } : { missionId, outcome });
    const state = campaignState(campaign);

    return { state, finishedNow: state.finished && !wasFinished, unsaved };
}

// Records the result of a played scenario or tutorial, the same way as recordCampaignResult. Gives it back if it
// couldn't be saved.
async function recordItemResult(item: ItemRef, outcome: MissionOutcome) {
    return saveResult(item.kind, item, { missionId: item.id, outcome });
}

/**
 * Told of each mission's game once it has closed. A listener is called before the game's result is recorded,
 * so it sees the progress the mission was launched from. What it gives back is called once the result is in
 * the save, or with the result if it couldn't be saved, or at once for a game with no result.
 */
export type MissionEndListener = (ended: MissionEnded) => ((unsaved?: UnsavedResult) => void) | undefined;

const missionEndListeners = new Set<MissionEndListener>();

// Gives the function that stops the listener being told.
function onMissionEnded(listener: MissionEndListener) {
    missionEndListeners.add(listener);

    return () => {
        missionEndListeners.delete(listener);
    };
}

/**
 * A launched mission's game has closed, as main reports it. A game that was won or lost has its result recorded
 * here, once, whichever view launched it, as one reported by hand is, with the variables a campaign's mission
 * reported. A game with no result, which the player quit, records nothing.
 */
async function missionEnded(ended: MissionEnded) {
    const afterwards = [...missionEndListeners].map((listener) => listener(ended));
    let unsaved: UnsavedResult | undefined;
    if (ended.result) {
        const { outcome, variables } = ended.result;
        // Variables are a campaign's: a scenario or tutorial has nowhere to keep them.
        const reported = ended.item.kind === "campaign" && variables ? { variables } : {};
        unsaved = await saveResult(ended.item.kind, ended.item, { missionId: ended.missionId, outcome, ...reported });
    }
    for (const then of afterwards) {
        then?.(unsaved);
    }
}

// Gives the message to show if it couldn't be deleted.
async function deleteSave(kind: SingleplayerKind, ref: SingleplayerItemRef): Promise<TranslationKey | undefined> {
    const deleted = await fromMain(() => singleplayerApi.deleteSave(kind, ref), saveFailureKeys, "save_failed");
    if ("reason" in deleted) {
        singleplayerActions.saveFailed(saveKey(kind, ref), deleted.reason);
        return saveFailureKeys[deleted.reason];
    }
    await inOrder(() => singleplayerActions.saveRemoved(saveKey(kind, ref)));
    return undefined;
}

// Deletes the save of every tutorial in one root, which are shown and completed as one group.
async function deleteTutorialSaves(source: ContentSource, rootId: string) {
    for (const tutorial of tutorialsOf(source, rootId)) {
        await deleteSave("tutorial", tutorial);
    }
}

// Deletes the saves that can't be used of one root's tutorials, leaving the others' progress.
async function deleteUnusableTutorialSaves(source: ContentSource, rootId: string) {
    for (const tutorial of tutorialsOf(source, rootId).filter((tutorial) => saveUnusable("tutorial", tutorial))) {
        await deleteSave("tutorial", tutorial);
    }
}

// Deletes the saves of one root's tutorials that main refused as from a newer version, leaving the others' progress.
async function deleteNewerTutorialSaves(source: ContentSource, rootId: string) {
    for (const tutorial of tutorialsOf(source, rootId).filter((tutorial) => refusedAsNewer("tutorial", tutorial))) {
        await deleteSave("tutorial", tutorial);
    }
}

// Deletes every singleplayer save, for the settings menu. Gives the message to show if it failed part way;
// main has then reported each save it did delete.
async function deleteAllSaves(): Promise<TranslationKey | undefined> {
    const deleted = await fromMain(() => singleplayerApi.deleteAllSaves(), saveFailureKeys, "save_failed");
    if ("reason" in deleted) {
        return saveFailureKeys[deleted.reason];
    }
    await inOrder(() => singleplayerActions.allSavesDeleted());
    return undefined;
}

// Why an item can't be played on this install: a map that is neither installed nor shipped with it, an engine
// and game pair the install lacks, no mission archive to launch, or, for a campaign, no start mission that can be
// played. These views are dev-only, so such an item is dimmed with the reason rather than hidden.
export type UnplayableReason = { map: string } | { compatibility: string } | { noArchive: true } | { startMissions: true };

// The engine and game pairs this install can play, or undefined where it can download any engine and game.
// Any installed engine with any installed game: the install's default pair is only what skirmish uses.
function availablePairs(): Compatibility | undefined {
    if (editionLogic.canAcquire("engine") && editionLogic.canAcquire("game")) {
        return undefined;
    }
    const games = [...gameStore.availableGameVersions.keys()];

    return installedEngineVersions.value.map((installed) => ({ engineVersion: installed.id, gameVersions: games }));
}

function pairReason(compatibility: DeepReadonly<ItemCompatibility>): UnplayableReason | undefined {
    const available = availablePairs();
    if (!available || compatibility === DEV_COMPATIBILITY || isCompatible(compatibility, available)) {
        return undefined;
    }

    return { compatibility: describeCompatibility(compatibility) };
}

// The archive holds the mission's Lua, so there is nothing to launch without it. A campaign has one for all
// its missions.
function archiveReason(item: DeepReadonly<{ archivePath?: string }>): UnplayableReason | undefined {
    return item.archivePath ? undefined : { noArchive: true };
}

// The maps an item ships are its own: they never join the installed maps, and only it can use them.
function mapReason(mapName: string, shipped: readonly string[]): UnplayableReason | undefined {
    return !shipped.includes(mapName) && editionLogic.isUnavailable({ type: "map", id: mapName }) ? { map: mapName } : undefined;
}

function itemUnplayable(item: DeepReadonly<SingleplayerScenario>): UnplayableReason | undefined {
    return pairReason(item.compatibility) ?? archiveReason(item) ?? mapReason(item.manifest.mapName, item.maps);
}

function missionUnplayable(campaign: DeepReadonly<SingleplayerCampaign>, mission: DeepReadonly<SingleplayerMission>): UnplayableReason | undefined {
    return pairReason(campaign.compatibility) ?? archiveReason(campaign) ?? mapReason(mission.manifest.mapName, [...mission.maps, ...campaign.sharedMaps]);
}

function campaignUnplayable(campaign: DeepReadonly<SingleplayerCampaign>): UnplayableReason | undefined {
    const whole = pairReason(campaign.compatibility) ?? archiveReason(campaign);
    if (whole) {
        return whole;
    }
    const starts = campaign.missions.filter((mission) => campaign.config.startMission.includes(mission.id));

    return starts.every((mission) => missionUnplayable(campaign, mission)) ? { startMissions: true } : undefined;
}

// The reason as the message to show.
function unplayableText(reason: UnplayableReason): { key: TranslationKey; params: Record<string, string> } {
    if ("map" in reason) {
        return { key: "lobby.singleplayer.content.unplayable.map", params: { map: reason.map } };
    }
    if ("compatibility" in reason) {
        return { key: "lobby.singleplayer.content.unplayable.compatibility", params: { compatibility: reason.compatibility } };
    }
    if ("noArchive" in reason) {
        return { key: "lobby.singleplayer.content.unplayable.noArchive", params: {} };
    }

    return { key: "lobby.singleplayer.content.unplayable.startMissions", params: {} };
}

// For the log, in English, so a missing map or engine and game can be found from a player's log.
function unplayableLog(reason: UnplayableReason): string {
    if ("map" in reason) {
        return `needs map "${reason.map}", which is not installed`;
    }
    if ("compatibility" in reason) {
        return `needs ${reason.compatibility}, which this install does not have`;
    }
    if ("noArchive" in reason) {
        return "has no mission archive";
    }

    return "has no start mission that can be played";
}

const english = (key: string, tables: readonly LanguageTables[]) => resolveContentText(key, FALLBACK_LOCALE, tables);

// One line for each item that can't be played. A campaign that can't be played for its engine and game, or for
// want of its archive, is one line, rather than one for each of its missions. Nothing can be judged before the edition is known: the
// watcher starts alongside the info's own load.
const unplayableLines = computed(() => {
    const content = singleplayerStore.content;
    if (!content || !infosStore.isInitialized) {
        return [];
    }
    const lines: string[] = [];
    for (const campaign of content.campaigns) {
        const title = english(campaign.config.titleKey, [campaign.language]);
        const reason = campaignUnplayable(campaign);
        if (reason) {
            lines.push(`Campaign unavailable: ${campaign.id} "${title}" ${unplayableLog(reason)}`);
        }
        if (reason && ("compatibility" in reason || "noArchive" in reason)) {
            continue;
        }
        for (const mission of campaign.missions) {
            const missionReason = missionUnplayable(campaign, mission);
            if (missionReason) {
                const missionTitle = english(mission.manifest.titleKey, [mission.language, campaign.language]);
                lines.push(`Campaign mission unavailable: ${campaign.id}/${mission.id} "${missionTitle}" ${unplayableLog(missionReason)}`);
            }
        }
    }
    for (const item of [...content.scenarios, ...content.tutorials]) {
        const reason = itemUnplayable(item);
        if (reason) {
            const kind = item.kind === "scenario" ? "Scenario" : "Tutorial";
            lines.push(`${kind} unavailable: ${item.id} "${english(item.manifest.titleKey, [item.language])}" ${unplayableLog(reason)}`);
        }
    }

    return lines;
});

// Each line once per content load. The installed maps, engines and games can arrive after the content, so a
// line is logged when it first applies rather than only when the content arrives.
function logUnplayable() {
    const logged = new Set<string>();
    watch(
        () => singleplayerStore.content,
        () => logged.clear()
    );
    watch(
        unplayableLines,
        (lines) => {
            for (const line of lines.filter((line) => !logged.has(line))) {
                logged.add(line);
                console.warn(line);
            }
        },
        { immediate: true }
    );
}

const versionsKey = (kind: SingleplayerKind, item: SingleplayerItemRef, missionId?: string) => `${saveKey(kind, item)}/${missionId ?? ""}`;

// The engine and game dev mode chose for a mission. A campaign mission names its mission.
function chosenVersions(kind: SingleplayerKind, item: SingleplayerItemRef, missionId?: string): ChosenVersions {
    return { ...singleplayerStore.chosenVersions.get(versionsKey(kind, item, missionId)) };
}

function chooseVersions(kind: SingleplayerKind, item: SingleplayerItemRef, missionId: string | undefined, versions: ChosenVersions) {
    singleplayerActions.versionsChosen(versionsKey(kind, item, missionId), versions);
}

// Starts a mission, or says why main didn't. Main checks again what the views only showed. A save main found it
// can't use is marked as such, as when it refuses a result. Once the game has closed main reports how the mission
// ended, to missionEnded. Outside dev mode, launch picks the engine and game.
async function launch(kind: SingleplayerKind, item: SingleplayerItemRef, missionId?: string): Promise<TranslationKey | undefined> {
    const versions = settingsStore.devMode ? chosenVersions(kind, item, missionId) : {};
    const launched = await fromMain<void, SingleplayerLaunchFailure>(() => singleplayerApi.launch(kind, item, missionId, me.username, versions), launchFailureKeys, "launch_failed");
    if ("reason" in launched && launched.reason === "save_unusable") {
        singleplayerActions.saveUnusable(saveKey(kind, item));
    }

    return "reason" in launched ? launchFailureKeys[launched.reason] : undefined;
}

// The item's suspended mission, if it has one. Playing any of the item's missions from the start discards it.
function suspendedOf(kind: SingleplayerKind, ref: SingleplayerItemRef): DeepReadonly<SuspendedMission> | undefined {
    return singleplayerStore.suspended.get(saveKey(kind, ref));
}

// Why the suspended mission can't be continued, as the message to show.
function suspendedUnusableText(reason: SuspendedUnusable): TranslationKey {
    return suspendedUnusableKeys[reason];
}

// Continues the item's suspended mission, or says why main didn't. What main found is read again, so the views
// show whether it can still be continued.
async function continueMission(kind: SingleplayerKind, item: SingleplayerItemRef): Promise<TranslationKey | undefined> {
    const launched = await fromMain<void, SingleplayerLaunchFailure>(() => singleplayerApi.continueMission(kind, item), launchFailureKeys, "launch_failed");
    if ("reason" in launched) {
        if (launched.reason === "save_unusable") {
            singleplayerActions.saveUnusable(saveKey(kind, item));
        }
        if (launched.reason === "suspended_missing" || launched.reason === "suspended_unusable") {
            await loadSuspended();
        }
        return launchFailureKeys[launched.reason];
    }

    return undefined;
}

// Gives the message to show if it couldn't be deleted.
async function deleteSuspended(kind: SingleplayerKind, item: SingleplayerItemRef): Promise<TranslationKey | undefined> {
    const deleted = await fromMain(() => singleplayerApi.deleteSuspended(kind, item), saveFailureKeys, "save_failed");

    return "reason" in deleted ? saveFailureKeys[deleted.reason] : undefined;
}

export const singleplayerLogic = {
    loadContent,
    loadWhatFailed,
    loadSaves,
    loadErrorOf,
    savesLoadErrorOf,
    saveUnusable,
    refusedAsNewer,
    campaignSaveStatus,
    campaignSaveProblem,
    saveProblem,
    campaignState,
    campaignStarted,
    startCampaign,
    campaignCompleted,
    variablesOf,
    difficultyName,
    offeredDifficulties,
    campaignDifficulty,
    itemDifficulty,
    setDifficulty,
    itemCompleted,
    saveErrorOf,
    tutorialsOf,
    tutorialsCompleted,
    recordCampaignResult,
    recordItemResult,
    saveResultAgain,
    onMissionEnded,
    deleteSave,
    deleteTutorialSaves,
    deleteUnusableTutorialSaves,
    deleteNewerTutorialSaves,
    deleteAllSaves,
    itemUnplayable,
    missionUnplayable,
    campaignUnplayable,
    unplayableText,
    launch,
    chosenVersions,
    chooseVersions,
    suspendedOf,
    suspendedUnusableText,
    continueMission,
    deleteSuspended,
};
