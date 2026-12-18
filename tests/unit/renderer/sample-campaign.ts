// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The sample campaign of tests/fixtures/content, as main's loader would hand it to the renderer: three of its
// missions, with their manifests and language files as the fixtures have them.
//
//   tutorial   no language folder of its own: its text is in the campaign's shared/language
//   mission01  everything a mission can have: a description, an image, and a French title
//   mission02  no image, English only

import type { LanguageTables } from "@shared/content/content-text";
import type { CampaignConfig } from "@shared/content/schema/campaign-config";
import type { MissionManifest } from "@shared/content/schema/mission-manifest";
import type { SingleplayerCampaign, SingleplayerMission } from "@shared/content/singleplayer";
import campaignConfig from "../../fixtures/content/campaigns/sample-campaign/campaignConfig.json";
import mission01En from "../../fixtures/content/campaigns/sample-campaign/mission01/language/en.json";
import mission01Fr from "../../fixtures/content/campaigns/sample-campaign/mission01/language/fr.json";
import mission01Manifest from "../../fixtures/content/campaigns/sample-campaign/mission01/manifest.json";
import mission02En from "../../fixtures/content/campaigns/sample-campaign/mission02/language/en.json";
import mission02Manifest from "../../fixtures/content/campaigns/sample-campaign/mission02/manifest.json";
import sharedEn from "../../fixtures/content/campaigns/sample-campaign/shared/language/en.json";
import sharedFr from "../../fixtures/content/campaigns/sample-campaign/shared/language/fr.json";
import tutorialManifest from "../../fixtures/content/campaigns/sample-campaign/tutorial/manifest.json";

// Where main would serve the campaign's shared/media from. Any URL does: nothing here loads it.
export const MEDIA_URL = "bar://content/sample-campaign/shared/media";

function mission(manifest: MissionManifest, language: LanguageTables): SingleplayerMission {
    return {
        id: manifest.missionId,
        path: "",
        manifest,
        configs: { default: { alliances: { players: ["player"] }, playerTeam: ["player"] }, numPlayers: {} },
        language,
        imageUrl: manifest.image && `${MEDIA_URL}/${manifest.image}`,
        backgroundImageUrl: manifest.backgroundImage && `${MEDIA_URL}/${manifest.backgroundImage}`,
        maps: [],
    };
}

export function sampleCampaign(): SingleplayerCampaign {
    const config = campaignConfig as CampaignConfig;

    return {
        kind: "campaign",
        source: "official",
        rootId: "official",
        id: config.campaignId,
        path: "",
        config,
        credits: [],
        language: { en: sharedEn, fr: sharedFr },
        compatibility: config.compatibility,
        sharedMaps: [],
        difficulties: config.difficulties,
        defaultDifficulty: config.defaultDifficulty,
        missions: [mission(tutorialManifest, {}), mission(mission01Manifest, { en: mission01En, fr: mission01Fr }), mission(mission02Manifest, { en: mission02En })],
    };
}
