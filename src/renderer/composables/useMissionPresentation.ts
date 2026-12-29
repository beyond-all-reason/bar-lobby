// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { computed } from "vue";
import { useTypedI18n } from "@renderer/i18n";
import { currentCampaign, onShow } from "@renderer/logic/campaign-flow";
import { missionPresentationLogic } from "@renderer/logic/mission-presentation";

/**
 * The pack's presentation material for the mission on show, in the lobby's language. None for a mission the pack
 * has nothing for, and none on the tutorial: the pack's material is kept by campaign.
 */
export function useMissionPresentation() {
    const { locale } = useTypedI18n();

    return computed(() => missionPresentationLogic.of(currentCampaign.value?.id, onShow.value?.id, locale.value));
}
