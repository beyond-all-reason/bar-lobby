// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { computed, toValue, type MaybeRefOrGetter } from "vue";
import { useTypedI18n } from "@renderer/i18n";
import { enginesStore } from "@renderer/store/engine.store";
import { gameStore } from "@renderer/store/game.store";
import { BARB_AI, BARB_PROFILES } from "@shared/battle-types";

/** The selected engine's or game's option sections for an AI, and its difficulty profiles if it has any. */
export function useBotOptions(shortName: MaybeRefOrGetter<string | undefined>) {
    const { t } = useTypedI18n();

    const sections = computed(() => {
        const name = toValue(shortName);
        return [...(enginesStore.selectedEngineVersion?.ais || []), ...(gameStore.selectedGameVersion?.ais || [])].find((ai) => ai.shortName === name)?.options || [];
    });

    const profileOption = computed(() => {
        const option = sections.value.flatMap((section) => section.options).find((option) => option.key === "profile" && !option.hidden);
        return option?.type === "list" ? option : undefined;
    });

    const profileChoices = computed(() => {
        if (!profileOption.value) return [];
        const known = toValue(shortName) === BARB_AI ? BARB_PROFILES.map((key) => ({ key, name: t(`lobby.components.battle.botParticipant.profiles.${key}`) })) : [];
        const others = profileOption.value.options.filter((option) => !known.some((k) => k.key === option.key)).map(({ key, name }) => ({ key, name }));
        return [...known, ...others];
    });

    return { sections, profileOption, profileChoices };
}
