// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The campaign flow in the address. The flow is one route, and where the player is in it is written in that route's
// query: the track (a campaign, or the tutorial), the mission on show and the step.
//
//   /play/campaign                                          campaign select
//   /play/campaign?campaign=sample-campaign&mission=mission02&step=overview
//   /play/campaign?tutorial=official&step=hub
//
// The two are kept as one. A step taken in the flow is written to the address, and an address gone to (back, the
// section's remembered address, the debug sidebar) is taken up by the flow. Arriving at the bare route from another
// one is not a request for campaign select: whatever asked for the campaign has already said where in it, so the
// flow's place is written to the address instead.
//
// Only the game, or the player asking for it, moves the flow on to a mission's start, debrief or results. An address
// with one of those steps may be an old one, such as the section's remembered address once the game has closed, and
// taking up its start would launch the mission again. For the mission the flow is on it gets the flow's place, and for
// any other the place the mission is played from.

import { computed, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import type { LocationQuery } from "vue-router";
import { campaignFlow, campaignFlowLogic, campaigns as flowCampaigns } from "@renderer/logic/campaign-flow";
import type { CampaignStep } from "@renderer/logic/campaign-flow";
import { singleplayerStore } from "@renderer/store/singleplayer.store";
import type { ContentSource } from "@shared/content/singleplayer";

export const CAMPAIGN_PATH = "/play/campaign";

const STEPS: CampaignStep[] = ["select", "hub", "overview", "briefing", "start", "debrief", "results"];
// Steps that pass while a mission runs or ends: they take the place of the address before them, not a place after it.
const PASSING: CampaignStep[] = ["start", "debrief", "results"];

type FlowQuery = Record<string, string>;

const campaigns = () => flowCampaigns.value;
const tutorials = () => singleplayerStore.content?.tutorials ?? [];

/** The flow's place as a query. The source and root are only written when the id alone could mean another. */
function queryOfFlow(): FlowQuery {
    const query: FlowQuery = {};
    if (campaignFlow.step === "select") return query;
    const { campaign, tutorial } = campaignFlow;
    if (tutorial) {
        query.tutorial = tutorial.rootId;
        if (tutorials().some((item) => item.rootId === tutorial.rootId && item.source !== tutorial.source)) query.source = tutorial.source;
    } else if (campaign) {
        query.campaign = campaign.id;
        if (campaigns().some((item) => item.id === campaign.id && (item.source !== campaign.source || item.rootId !== campaign.rootId))) {
            query.source = campaign.source;
            query.root = campaign.rootId;
        }
    }
    if (campaignFlow.missionId) query.mission = campaignFlow.missionId;
    query.step = campaignFlow.step;
    return query;
}

const text = (value: LocationQuery[string]) => (typeof value === "string" ? value : undefined);
const sameQuery = (query: LocationQuery, flow: FlowQuery) => {
    const keys = Object.keys(query);
    return keys.length === Object.keys(flow).length && keys.every((key) => query[key] === flow[key]);
};

/** Puts the flow where a query says. A query that names nothing the install has is campaign select. */
function takeUp(query: LocationQuery): void {
    const step = STEPS.find((known) => known === text(query.step));
    const source = text(query.source) as ContentSource | undefined;
    const tutorial = tutorials().find((item) => item.rootId === text(query.tutorial) && (!source || item.source === source));
    const campaign = campaigns().find((item) => item.id === text(query.campaign) && (!source || item.source === source) && (!text(query.root) || item.rootId === text(query.root)));
    if (!step || step === "select" || (!tutorial && !campaign)) {
        campaignFlowLogic.toSelect();
        return;
    }
    const passing = PASSING.includes(step);
    const here = queryOfFlow();
    if (passing && sameQuery({ ...query, step: here.step }, here)) return;
    campaignFlow.tutorial = tutorial ? { source: tutorial.source, rootId: tutorial.rootId } : undefined;
    campaignFlow.campaign = tutorial || !campaign ? undefined : { source: campaign.source, rootId: campaign.rootId, id: campaign.id };
    campaignFlow.missionId = text(query.mission);
    campaignFlow.step = passing ? (tutorial ? "hub" : "overview") : step;
}

/** For the campaign's view: keeps the flow and the address as one while it is shown. */
export function useCampaignRoute(): void {
    const route = useRoute();
    const router = useRouter();
    const flowQuery = computed(queryOfFlow);
    const onRoute = () => route.path === CAMPAIGN_PATH;
    // A query that names a track cannot be read before the content that has the track.
    const readable = () => !!singleplayerStore.content || Object.keys(route.query).length === 0;

    // The flow's place as last taken from an address: that address is this watcher's to put right, not the other's.
    let taken: string | undefined;

    // The address changed: the flow follows, except on arriving at the bare route, where the address follows the flow.
    watch(
        () => [route.path, JSON.stringify(route.query), !!singleplayerStore.content] as const,
        ([path], before) => {
            if (path !== CAMPAIGN_PATH || !readable() || sameQuery(route.query, flowQuery.value)) return;
            const arriving = before?.[0] !== CAMPAIGN_PATH;
            if (!arriving || Object.keys(route.query).length > 0) {
                takeUp(route.query);
                taken = JSON.stringify(flowQuery.value);
            }
            // The flow's place stands in the address: on arriving bare, or where the address asked for what could
            // not be given (a campaign the install does not have, results with none to show).
            if (!sameQuery(route.query, flowQuery.value)) router.replace({ path: CAMPAIGN_PATH, query: flowQuery.value });
        },
        { immediate: true }
    );

    // The flow changed: the address follows.
    watch(
        () => JSON.stringify(flowQuery.value),
        (now) => {
            const fromAddress = now === taken;
            taken = undefined;
            if (fromAddress || !onRoute() || !readable() || sameQuery(route.query, flowQuery.value)) return;
            const to = { path: CAMPAIGN_PATH, query: flowQuery.value };
            if (PASSING.includes(campaignFlow.step)) router.replace(to);
            else router.push(to);
        }
    );
}
