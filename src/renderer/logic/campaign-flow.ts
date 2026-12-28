// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The campaign flow: one route, its steps held as state (the campaign view's useCampaignRoute writes them in the route's
// query, and takes them from it). Each step says where the scene goes; a step's screen is
// drawn once the scene has arrived there. A track is either a campaign, whose missions unlock as they are won, or
// the tutorial, whose missions are all open and are played from its planet screen. Progress is the real save: what
// the necklace shows, which mission is next and whether a track is finished are worked out from it each time.
//
// A mission's result comes from the game: once the game has closed, main reports how the mission ended, the result
// is recorded, and the flow shows it. In development a result can also be reported by hand, and any mission of a
// campaign can be put on show, reached or not (see devMissions).

import { computed, markRaw, reactive } from "vue";
import { missionPresentationLogic } from "@renderer/logic/mission-presentation";
import { singleplayerLogic, type UnsavedResult } from "@renderer/logic/singleplayer";
import { LANDING, Placement, setContentPictures } from "@renderer/logic/scene";
import { singleplayerStore } from "@renderer/store/singleplayer.store";
import type { MissionOutcome } from "@shared/content/campaign-progress";
import type { LanguageTables } from "@shared/content/content-text";
import type { MissionEnded, MissionResult } from "@shared/content/mission-result";
import type { Difficulty } from "@shared/content/schema/common";
import type { TranslationKey } from "@renderer/i18n";
import { isSameItem, type ContentSource, type SingleplayerCampaign, type SingleplayerItemRef, type SingleplayerScenario } from "@shared/content/singleplayer";

export type CampaignStep = "select" | "hub" | "overview" | "briefing" | "start" | "debrief" | "results";

// The body the campaign select screen stands on. The same body the home screens land on.
export const HOME_BODY = "home";

// The shot of the scene each step stands on.
const SHOTS: Record<CampaignStep, string> = {
    select: LANDING,
    hub: "hub",
    overview: "overview",
    briefing: "briefing",
    start: "drop",
    debrief: "debrief",
    results: "debrief",
};

export const campaignFlow = reactive<{
    step: CampaignStep;
    campaign?: SingleplayerItemRef;
    tutorial?: { source: ContentSource; rootId: string };
    // The mission on show: the necklace's selection.
    missionId?: string;
    // The last result recorded, for the results screen.
    outcome?: MissionOutcome;
    // How long the mission of that result took in game time, where a game was played and its replay says.
    missionTimeMs?: number;
    // The result on show, where it couldn't be saved, until it is.
    unsaved?: UnsavedResult;
    savingAgain?: boolean;
    // The player skipped the tutorial offer on campaign select. Remembered until the client closes.
    tutorialSkipped?: boolean;
    // Whether the game of the mission being started has loaded, or why it could not, as the message to show.
    launched?: boolean;
    launchFailure?: TranslationKey;
    // The player is being asked whether starting the mission on show may discard the saved game.
    confirmingDiscard?: boolean;
}>({ step: "select" });

/** One mission of a track, in the shape every screen reads. */
export interface MissionEntry {
    id: string;
    number: number;
    titleKey: string;
    descriptionKey: string;
    // The language tables its text is looked up in, most specific first.
    language: LanguageTables[];
    imageUrl?: string;
    backgroundImageUrl?: string;
    completed: boolean;
    available: boolean;
}

/**
 * The campaigns this flow plays: the official ones. A campaign of the player's own is not listed here, is never
 * the one under way and cannot be opened by an address, so an edition without official content has none. Nor is one
 * the branding pack still announces as not ready (see missionPresentationLogic.open).
 */
export const campaigns = computed(() => missionPresentationLogic.open(((singleplayerStore.content?.campaigns ?? []) as SingleplayerCampaign[]).filter((campaign) => campaign.source === "official")));

export const currentCampaign = computed(() => {
    const ref = campaignFlow.campaign;
    return ref && campaigns.value.find((campaign) => isSameItem(campaign, ref));
});

const tutorialItems = computed(() => {
    const root = campaignFlow.tutorial;
    return (root ? singleplayerLogic.tutorialsOf(root.source, root.rootId) : []) as SingleplayerScenario[];
});

export const onTutorial = computed(() => !!campaignFlow.tutorial);

function campaignEntries(campaign: SingleplayerCampaign): MissionEntry[] {
    const state = singleplayerLogic.campaignState(campaign);
    return campaign.missions.map((mission, index) => ({
        id: mission.id,
        number: index + 1,
        titleKey: mission.manifest.titleKey,
        descriptionKey: mission.manifest.descriptionKey,
        language: [mission.language, campaign.language],
        imageUrl: mission.imageUrl,
        backgroundImageUrl: mission.backgroundImageUrl ?? campaign.backgroundImageUrl,
        completed: state.completed.includes(mission.id),
        available: state.available.includes(mission.id),
    }));
}

/** The missions of the track on show, in order. */
export const entries = computed<MissionEntry[]>(() => {
    if (campaignFlow.tutorial) {
        // The tutorial's missions open in order, like a campaign's: each once the one before it is won.
        const items = tutorialItems.value;
        return items.map((item, index) => ({
            id: item.id,
            number: index + 1,
            titleKey: item.manifest.titleKey,
            descriptionKey: item.manifest.descriptionKey,
            language: [item.language],
            imageUrl: item.imageUrl,
            backgroundImageUrl: item.backgroundImageUrl,
            completed: singleplayerLogic.itemCompleted(item),
            available: index === 0 || singleplayerLogic.itemCompleted(items[index - 1]),
        }));
    }
    return currentCampaign.value ? campaignEntries(currentCampaign.value) : [];
});

/** The next mission to be played: the first available one not yet won. When every one is won, the last. */
export function nextOf(list: MissionEntry[]): MissionEntry | undefined {
    return list.find((entry) => entry.available && !entry.completed) ?? list.at(-1);
}

export const nextEntry = computed(() => nextOf(entries.value));

/** The missions reached: those won and the next one, never a later one. What the necklace and the callouts show. */
export const necklaceEntries = computed(() => entries.value.filter((entry) => entry.completed || entry.id === nextEntry.value?.id));

export const finished = computed(() => entries.value.length > 0 && entries.value.every((entry) => entry.completed));

export const onShow = computed(() => entries.value.find((entry) => entry.id === campaignFlow.missionId) ?? nextEntry.value);

/** Development only: the campaign whose missions can be opened by hand. The one the flow has open, or else the first. */
export const devCampaign = computed(() => currentCampaign.value ?? campaigns.value.at(0));

/** Development only: every mission of that campaign in its order, reached or not. */
export const devMissions = computed<MissionEntry[]>(() => (devCampaign.value ? campaignEntries(devCampaign.value) : []));

// The mission of the campaign left part-way, where it can be continued. Its result goes in the campaign's save, so
// main doesn't launch it over one that can't be used.
function savedMissionOf(campaign: SingleplayerCampaign): string | undefined {
    const suspended = singleplayerLogic.suspendedOf("campaign", campaign);
    return suspended && !suspended.unusable && singleplayerLogic.campaignSaveStatus(campaign) === "compatible" ? suspended.missionId : undefined;
}

/** Whether the player has the campaign under way: started and not finished, or with a mission to continue. */
export function isUnderWay(campaign: SingleplayerCampaign): boolean {
    return !!savedMissionOf(campaign) || (singleplayerLogic.campaignStarted(campaign) && !singleplayerLogic.campaignCompleted(campaign));
}

/** The campaign the player has under way: the one last opened, or else one with a mission to continue, or else the first. None for a new player. */
export const campaignUnderWay = computed(() => {
    const open = currentCampaign.value;
    if (open && isUnderWay(open)) return open;
    return campaigns.value.find(savedMissionOf) ?? campaigns.value.find(isUnderWay);
});

/** The mission a campaign opens on: the one to continue, or else the next. */
export function openingEntry(campaign: SingleplayerCampaign): MissionEntry | undefined {
    const list = campaignEntries(campaign);
    const saved = savedMissionOf(campaign);
    return list.find((entry) => entry.id === saved) ?? nextOf(list);
}

/**
 * Past campaign select the screens are the campaign's alone: the logo and the top cluster are not drawn. Settings
 * alone stays in their place, on every step, the briefing and the debrief among them.
 */
export const campaignHidesTop = computed(() => campaignFlow.step !== "select");

/** What the scene, and the pack's table of places, call the track on show: its campaign, or the tutorial's root. */
export const trackBody = computed(() => (campaignFlow.tutorial ? `tutorial:${campaignFlow.tutorial.rootId}` : currentCampaign.value?.id));

/** Where the scene is for the step on show. A track's body is its campaign, or the tutorial's root. */
export const placement = computed<Placement>(() => {
    const body = trackBody.value;
    if (campaignFlow.step === "select" || !body) return { shot: LANDING, body: HOME_BODY };
    // The tutorial's planet screen looks at the whole planet, not at one mission.
    const site = campaignFlow.step === "hub" ? undefined : onShow.value?.id;
    return { shot: SHOTS[campaignFlow.step], body, site };
});

// The content's own art behind the flow: the mission's background picture, or else its campaign's.
setContentPictures((to) => {
    if (to.shot === LANDING) return undefined;
    const list = entries.value;
    return (to.site ? list.find((entry) => entry.id === to.site) : list[0])?.backgroundImageUrl;
});

// ---- what a mission can do, whichever track it is on ----

const tutorialItem = (id?: string) => tutorialItems.value.find((item) => item.id === id);

/** The tutorial mission on show, when the tutorial is open. */
export const tutorialOnShow = computed(() => tutorialItem(onShow.value?.id));

/** Why a mission cannot be launched here, if it cannot. */
export function unplayableOf(id?: string): { key: TranslationKey; params: Record<string, string> } | undefined {
    const campaign = currentCampaign.value;
    const item = tutorialItem(id);
    const mission = campaign?.missions.find((m) => m.id === id);
    const reason = item ? singleplayerLogic.itemUnplayable(item) : campaign && mission && singleplayerLogic.missionUnplayable(campaign, mission);
    return reason ? singleplayerLogic.unplayableText(reason) : undefined;
}

/** The difficulty of the mission on show: its campaign's, or the tutorial mission's own. */
export const difficulty = {
    offered(): Difficulty[] {
        const owner = tutorialItem(onShow.value?.id) ?? currentCampaign.value;
        return owner ? singleplayerLogic.offeredDifficulties(owner) : [];
    },
    chosen(): Difficulty | undefined {
        const item = tutorialItem(onShow.value?.id);
        if (item) return singleplayerLogic.itemDifficulty(item);
        return currentCampaign.value && singleplayerLogic.campaignDifficulty(currentCampaign.value);
    },
    set(value: Difficulty) {
        const item = tutorialItem(onShow.value?.id);
        if (item) singleplayerLogic.setDifficulty("tutorial", item, value);
        else if (currentCampaign.value) singleplayerLogic.setDifficulty("campaign", currentCampaign.value, value);
    },
};

/** The saved game that starting the mission on show discards: the tutorial mission's own, or its campaign's, whichever mission that is of. */
export const savedGame = computed(() => {
    const item = tutorialItem(onShow.value?.id);
    if (item) return singleplayerLogic.suspendedOf("tutorial", item);
    return currentCampaign.value && singleplayerLogic.suspendedOf("campaign", currentCampaign.value);
});

// Launches the mission on show. Gives the message to show if it could not start.
async function launchOnShow(): Promise<TranslationKey | undefined> {
    const id = onShow.value?.id;
    const item = tutorialItem(id);
    if (item) return singleplayerLogic.launch("tutorial", item);
    if (currentCampaign.value && id) return singleplayerLogic.launch("campaign", currentCampaign.value, id);
    return undefined;
}

let launches = 0;

// To the start screen, launching the mission once: the screen only shows how that goes, however often it is drawn.
async function startWith(launch: () => Promise<TranslationKey | undefined>) {
    const attempt = ++launches;
    campaignFlow.confirmingDiscard = false;
    campaignFlow.launched = false;
    campaignFlow.launchFailure = undefined;
    clearResult();
    campaignFlow.step = "start";
    const failure = await launch();
    if (attempt !== launches) return;
    campaignFlow.launched = !failure;
    campaignFlow.launchFailure = failure;
}

// The steps a mission is played from. Past them a result is already on show.
const BEFORE_RESULT: CampaignStep[] = ["hub", "overview", "briefing", "start"];

/** Whether a result can be reported by hand: a mission is on show at a step it is played from. */
export const canFinish = computed(() => BEFORE_RESULT.includes(campaignFlow.step) && !!onShow.value);

// Raw, as what is in it goes to main again, and a reactive object can't be sent.
function keepUnsaved(unsaved?: UnsavedResult) {
    campaignFlow.unsaved = unsaved && markRaw(unsaved);
}

// A result goes on show, once recorded or with what couldn't be saved.
function showResult(missionId: string, { outcome, durationMs }: MissionResult, unsaved?: UnsavedResult) {
    campaignFlow.missionId = missionId;
    campaignFlow.outcome = outcome;
    campaignFlow.missionTimeMs = durationMs;
    keepUnsaved(unsaved);
    // A victory is told first, in the debrief's dialogue; a defeat goes straight to the results.
    campaignFlow.step = outcome === "victory" ? "debrief" : "results";
}

function clearResult() {
    campaignFlow.outcome = undefined;
    campaignFlow.missionTimeMs = undefined;
    keepUnsaved(undefined);
}

// Whether a mission whose game has closed is the one on show, on the track that is open.
function isOnShow({ item, missionId }: MissionEnded) {
    const { campaign, tutorial } = campaignFlow;
    const onTrack = item.kind === "campaign" ? !!campaign && isSameItem(campaign, item) : item.kind === "tutorial" && tutorial?.source === item.source && tutorial.rootId === item.rootId;

    return onTrack && onShow.value?.id === missionId;
}

export const campaignFlowLogic = {
    /** Back to the campaign select screen. */
    toSelect() {
        campaignFlow.step = "select";
        clearResult();
    },
    /** Open a campaign on the mission to continue, or else its next. */
    open(campaign: SingleplayerCampaign) {
        clearResult();
        campaignFlow.tutorial = undefined;
        campaignFlow.campaign = { source: campaign.source, rootId: campaign.rootId, id: campaign.id };
        campaignFlow.missionId = openingEntry(campaign)?.id;
        campaignFlow.step = "overview";
    },
    /** Open the tutorial on its planet screen. */
    openTutorial(source: ContentSource, rootId: string) {
        campaignFlow.campaign = undefined;
        campaignFlow.tutorial = { source, rootId };
        campaignFlow.missionId = undefined;
        campaignFlow.step = "hub";
    },
    /**
     * Development only: opens a campaign on the mission named, at its overview, whether or not the save has reached
     * it. A result on show is put away. A mission the campaign does not have is not opened.
     */
    openMission(campaign: SingleplayerCampaign, missionId: string) {
        if (!campaign.missions.some((mission) => mission.id === missionId)) return;
        clearResult();
        campaignFlow.tutorial = undefined;
        campaignFlow.campaign = { source: campaign.source, rootId: campaign.rootId, id: campaign.id };
        campaignFlow.missionId = missionId;
        campaignFlow.step = "overview";
    },
    /** Put a mission on show, from the necklace or a callout. On the tutorial that opens its briefing. */
    showMission(missionId: string) {
        campaignFlow.missionId = missionId;
        campaignFlow.step = campaignFlow.tutorial ? "briefing" : "overview";
    },
    /** Back from a briefing or a mission: to the tutorial's planet, or to the campaign's mission overview. */
    back() {
        campaignFlow.step = campaignFlow.tutorial ? "hub" : "overview";
    },
    /** To the briefing of the mission on show. The campaign's progress starts with its first one. */
    briefing() {
        if (currentCampaign.value) void singleplayerLogic.startCampaign(currentCampaign.value);
        campaignFlow.step = "briefing";
    },
    /** Start the mission on show from the beginning. With a saved game to lose, the player is asked first. */
    start() {
        if (savedGame.value) campaignFlow.confirmingDiscard = true;
        else campaignFlowLogic.confirmStart();
    },
    confirmStart() {
        void startWith(launchOnShow);
    },
    cancelStart() {
        campaignFlow.confirmingDiscard = false;
    },
    /** Continue the tutorial mission on show, or the campaign's mission left part-way, from where it was saved. */
    continueMission() {
        const item = tutorialItem(onShow.value?.id);
        const campaign = currentCampaign.value;
        if (item) void startWith(() => singleplayerLogic.continueMission("tutorial", item));
        else if (campaign) void startWith(() => singleplayerLogic.continueMission("campaign", campaign));
    },
    /**
     * A mission's result reported by hand, in development: it is recorded in the save once, by the same rules as a
     * played one, then shown as a played one is. No game ran, so the result has no mission time.
     */
    async finish(outcome: MissionOutcome) {
        const id = onShow.value?.id;
        if (!id) return;
        const item = tutorialItem(id);
        let unsaved: UnsavedResult | undefined;
        if (item) unsaved = await singleplayerLogic.recordItemResult(item, outcome);
        else if (currentCampaign.value) ({ unsaved } = await singleplayerLogic.recordCampaignResult(currentCampaign.value, id, outcome));
        else return;
        showResult(id, { outcome }, unsaved);
    },
    /** Try again to save the result on show. It stays as unsaved, with why, if that fails too. */
    async saveAgain() {
        const { unsaved, savingAgain } = campaignFlow;
        if (!unsaved || savingAgain) return;
        campaignFlow.savingAgain = true;
        try {
            const still = await singleplayerLogic.saveResultAgain(unsaved);
            // The player may have moved on from the result meanwhile.
            if (campaignFlow.unsaved === unsaved) keepUnsaved(still);
        } finally {
            campaignFlow.savingAgain = false;
        }
    },
    /**
     * The game of the mission on show has closed. Its result, recorded by then if it could be, is shown as one
     * reported by hand is. With no result the player left the game unfinished, and is back where the mission is played from.
     */
    gameClosed(missionId: string, result?: MissionResult, unsaved?: UnsavedResult) {
        if (result) {
            if (BEFORE_RESULT.includes(campaignFlow.step)) showResult(missionId, result, unsaved);
        } else if (campaignFlow.step === "start") {
            campaignFlowLogic.back();
        }
    },
    /** From the results: back to where the track is played from, on its next mission. */
    next() {
        clearResult();
        if (campaignFlow.tutorial) {
            campaignFlow.missionId = undefined;
            campaignFlow.step = finished.value ? "select" : "hub";
            return;
        }
        campaignFlow.missionId = nextEntry.value?.id;
        campaignFlow.step = "overview";
    },
    /** From the debrief's dialogue to the results, on the same view. */
    results() {
        campaignFlow.step = "results";
    },
    retry() {
        campaignFlowLogic.start();
    },
};

// Whether the mission is the one on show is asked before its result is recorded, as winning it moves on which
// mission is next.
singleplayerLogic.onMissionEnded((ended) => {
    const { missionId, result } = ended;

    return isOnShow(ended) ? (unsaved) => campaignFlowLogic.gameClosed(missionId, result, unsaved) : undefined;
});
