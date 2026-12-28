<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<!--
Campaign select: the heading at the top centre, then each campaign the install has in a bottom corner, with its art
when it has some, the pack's kicker and mark for it, its title, pitch, progress and a button to start or continue it.
A campaign that cannot be played says why. An edition without official content has no campaigns to choose from, and
says the campaign is coming to Steam. Main menu, or Escape, leaves.

A branding pack can announce a campaign that is not ready yet. Beside the one campaign there is to play, it takes the
right-hand part of the screen (about a third, by the split token): from the dividing line on, the scene (or the pack's
picture for that part) is drained of colour, darkened and blurred, fading in across the line rather than cut along
it, and on it stand the pack's words for the campaign and a button that cannot be pressed. The layer comes up in place,
out of its own smoke. Opening the campaign on the left dissolves it again first, so the whole scene is back in view
before the camera sets off. Without such an
announcement there is no layer and no second block. When the pack has a burn texture, the part is filled with smoke
instead: layers of the texture in greys, moving slowly and interweaving, thinning out towards the line; without one it
is a plain fade.

Structure only; every value is a token.
-->

<template>
    <div class="campaign-select">
        <header v-show="official && !offerTutorial && !offerLeaving" class="heading">
            <div class="kicker">{{ t("lobby.campaignFlow.selectKicker") }}</div>
            <h1 class="title">{{ t("lobby.campaignFlow.selectTitle") }}</h1>
            <button v-if="tutorialRoot" class="tutorial-again" type="button" @click="tutorialAgain">
                {{ t("lobby.campaignFlow.tutorialKicker") }}
            </button>
        </header>

        <!--
        The line the tutorial offer travels down, drawn only while the offer is on it or leaving along it. Left on
        over the campaigns it divided nothing, and read as a fault in the scene behind: a stray hairline from the top
        of the screen down across the planet.
        -->
        <div v-if="offerTutorial || offerLeaving" class="rail"></div>
        <Transition name="rail" @after-leave="afterOfferLeft">
            <TutorialModal v-if="offerTutorial && !starting" key="tutorial" class="offer" @start="startTutorial" @skip="skipTutorial" />
        </Transition>
        <!-- An ordinary dialog over the screen, not a plate on the line. -->
        <SteamOfferModal v-if="!official" @leave="router.push('/play/menu')" />

        <!-- Under everything else on the screen: what is blurred is the scene behind, never the screen's own text. -->
        <Transition name="arrive" appear @after-leave="afterDissolve">
            <div
                v-if="upcomingShown && !opening"
                class="upcoming-layer"
                :class="{ burnt: !!burn }"
                :style="burn ? { '--_burn-image': burn, '--_smoke-image': smoke } : undefined"
                aria-hidden="true"
            >
                <img v-if="upcoming?.pictureUrl" class="picture" :src="upcoming.pictureUrl" alt="" />
                <div class="fill"></div>
                <div v-if="burn" class="smoke">
                    <span class="smoke-a"></span>
                    <span class="smoke-b"></span>
                    <span class="smoke-c"></span>
                    <span class="smoke-d"></span>
                </div>
                <div v-if="burn" class="hush"></div>
                <Icon class="badge" :icon="lockOutlineIcon" />
            </div>
        </Transition>

        <p v-if="loadError" class="note">{{ t(loadError) }}</p>
        <p v-if="savesLoadError" class="note">{{ t(savesLoadError) }}</p>
        <div v-if="campaignsShown" class="campaigns">
            <section
                v-for="(campaign, index) in campaigns"
                :style="{ '--slide-from': index % 2 ? 1 : -1, '--slide-order': index }"
                :key="`${campaign.source}:${campaign.rootId}:${campaign.id}`"
                class="campaign"
                :class="{ unplayable: !!singleplayerLogic.campaignUnplayable(campaign) }"
            >
                <!-- The campaign's own art, when it has some. Without it nothing holds its place. -->
                <div
                    v-if="campaign.backgroundImageUrl || campaign.logoUrl"
                    class="art"
                    :style="campaign.backgroundImageUrl ? { backgroundImage: `url(&quot;${campaign.backgroundImageUrl}&quot;)` } : {}"
                >
                    <img v-if="campaign.logoUrl" :src="campaign.logoUrl" alt="" />
                </div>
                <!-- The pack's kicker and mark for the campaign, as plain text and decoration. -->
                <div v-if="headOf(campaign).kicker || headOf(campaign).markUrl" class="head">
                    <img v-if="headOf(campaign).markUrl" class="mark" :src="headOf(campaign).markUrl" alt="" />
                    <span v-if="headOf(campaign).kicker" class="kicker">{{ headOf(campaign).kicker }}</span>
                </div>
                <h2 class="name">{{ text(campaign.config.titleKey, campaign.language) }}</h2>
                <p v-if="text(campaign.config.descriptionKey, campaign.language)" class="pitch">
                    {{ text(campaign.config.descriptionKey, campaign.language) }}
                </p>
                <p v-if="warning(campaign)" class="status warning">{{ warning(campaign) }}</p>
                <p v-else-if="isUnderWay(campaign)" class="status">
                    {{ t("lobby.campaignFlow.nextMission", { mission: nextTitle(campaign) }) }}
                </p>
                <p v-else-if="singleplayerLogic.campaignCompleted(campaign)" class="status">
                    {{ t("lobby.campaignFlow.campaignComplete") }}
                </p>
                <UiTenebriumButton @click="openCampaign(campaign)">
                    {{ started(campaign) ? t("lobby.campaignFlow.continueCampaign") : t("lobby.campaignFlow.startCampaign") }}
                </UiTenebriumButton>
            </section>
            <!-- Every word and picture here is the pack's, shown as plain text. Its button is disabled: it does nothing. -->
            <section v-if="upcoming" class="upcoming" :class="{ leaving: !!opening }">
                <div v-if="upcoming.kicker || upcoming.markUrl" class="head">
                    <span v-if="upcoming.kicker" class="kicker">{{ upcoming.kicker }}</span>
                    <img v-if="upcoming.markUrl" class="mark" :src="upcoming.markUrl" alt="" />
                </div>
                <h2 class="name">{{ upcoming.title }}</h2>
                <p v-if="upcoming.pitch" class="pitch">{{ upcoming.pitch }}</p>
                <p v-if="upcoming.status" class="status">
                    <Icon class="lock" :icon="lockIcon" aria-hidden="true" />
                    <span>{{ upcoming.status }}</span>
                </p>
                <button v-if="upcoming.button" class="locked" type="button" disabled>
                    <Icon class="lock" :icon="lockIcon" aria-hidden="true" />
                    <span>{{ upcoming.button }}</span>
                </button>
            </section>
        </div>
        <StartOverModal :item="startingOver" @started-over="startingOver && open(startingOver)" @close="startingOver = undefined" />

        <div class="main-menu">
            <button type="button" @click="toMainMenu">{{ t("lobby.campaignFlow.mainMenu") }}</button>
            <UiKeyHint>{{ t("lobby.campaignFlow.keyEsc") }}</UiKeyHint>
        </div>
    </div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onDeactivated, ref } from "vue";
import { Icon } from "@iconify/vue";
import lockIcon from "@iconify-icons/mdi/lock";
import lockOutlineIcon from "@iconify-icons/mdi/lock-outline";
import StartOverModal from "@renderer/components/campaign/StartOverModal.vue";
import SteamOfferModal from "@renderer/components/campaign/SteamOfferModal.vue";
import TutorialModal from "@renderer/components/campaign/TutorialModal.vue";
import { useRouter } from "vue-router";
import UiKeyHint from "@renderer/components/ui/UiKeyHint.vue";
import UiTenebriumButton from "@renderer/components/ui/UiTenebriumButton.vue";
import { useContentText } from "@renderer/composables/useContentText";
import { useScreenKeys } from "@renderer/composables/useScreenKeys";
import { useTypedI18n } from "@renderer/i18n";
import { campaignFlow, campaignFlowLogic, campaigns as flowCampaigns, isUnderWay, openingEntry } from "@renderer/logic/campaign-flow";
import { brandingLogic } from "@renderer/logic/branding";
import { editionLogic } from "@renderer/logic/edition";
import { missionPresentationLogic } from "@renderer/logic/mission-presentation";
import { singleplayerLogic } from "@renderer/logic/singleplayer";
import { singleplayerStore } from "@renderer/store/singleplayer.store";
import type { SingleplayerCampaign } from "@shared/content/singleplayer";

const { t, locale } = useTypedI18n();
const text = useContentText();
const router = useRouter();
const loadError = computed(() => singleplayerLogic.loadErrorOf());
const savesLoadError = computed(() => singleplayerLogic.savesLoadErrorOf());

// The campaigns, and the tutorial that is part of them, are official content. An edition without it shows neither:
// the Steam announcement stands where the tutorial offer would.
const official = editionLogic.officialContent;

// The official campaigns, in the order the content lists them. The player's own campaigns are not part of this flow.
const campaigns = flowCampaigns;
const tutorialRoot = computed(() => singleplayerStore.content?.tutorials[0]);
const tutorialCompleted = computed(
    () => !!tutorialRoot.value && singleplayerLogic.tutorialsCompleted(tutorialRoot.value.source, tutorialRoot.value.rootId)
);

// A player who has not finished the tutorial is offered it first, until they skip it. While it is offered, the
// campaigns are not shown: the attention is on the offer. They come in once it has gone.
const offerTutorial = computed(() => official.value && !!tutorialRoot.value && !campaignFlow.tutorialSkipped && !tutorialCompleted.value);
// After a skip, the campaigns wait until the offer has finished leaving.
// Either way the offer leaves down the line first: on a skip the campaigns come in, on a start the tutorial opens.
const offerLeaving = ref(false);
const starting = ref(false);
const campaignsShown = computed(() => official.value && !offerTutorial.value && !offerLeaving.value && !starting.value);
function skipTutorial() {
    offerLeaving.value = true;
    campaignFlow.tutorialSkipped = true;
}
function startTutorial() {
    starting.value = true;
    offerLeaving.value = true;
}
function afterOfferLeft() {
    offerLeaving.value = false;
    if (starting.value) openTutorial();
}
function openTutorial() {
    if (tutorialRoot.value) campaignFlowLogic.openTutorial(tutorialRoot.value.source, tutorialRoot.value.rootId);
}
// A completed tutorial is not offered again, so it opens at once.
function tutorialAgain() {
    if (tutorialCompleted.value) openTutorial();
    else campaignFlow.tutorialSkipped = false;
}

// A campaign the pack announces as not ready yet. It stands where a second campaign would, so it is not shown beside
// two to play. The install may already have content for it: the flow leaves that out.
const upcoming = computed(() => {
    if (!official.value || !singleplayerStore.content || campaigns.value.length > 1) return undefined;

    return missionPresentationLogic.upcoming(locale.value);
});
const upcomingShown = computed(() => !!upcoming.value && campaignsShown.value);
// The pack's textures as CSS images, for the smoke over the part beyond the line: the burn, and the smoke (which
// falls back to the burn). With no burn texture, in a pack without one or in unbranded mode, there is no smoke.
const asImage = (url?: string) => (url ? `url("${url}")` : undefined);
const burn = computed(() => asImage(brandingLogic.texture("tenebrium-burn")));
const smoke = computed(() => asImage(brandingLogic.texture("tenebrium-smoke") ?? brandingLogic.texture("tenebrium-burn")));

// The campaign being opened while the layer over the right-hand part dissolves: it opens once the layer has gone.
const opening = ref<SingleplayerCampaign>();
function open(campaign: SingleplayerCampaign) {
    if (opening.value) return;
    if (upcomingShown.value) opening.value = campaign;
    else campaignFlowLogic.open(campaign);
}
// The layer takes a moment to go, and the rest of the screen stays in use meanwhile: the player may leave for the
// main menu or open the tutorial. A campaign opens only for a player who is still here choosing one.
function afterDissolve() {
    const campaign = opening.value;
    opening.value = undefined;
    if (campaign && campaignFlow.step === "select" && campaignsShown.value) campaignFlowLogic.open(campaign);
}
// Leaving the screen (it is kept alive, so its transitions still end) calls the opening off.
const callOff = () => (opening.value = undefined);
onDeactivated(callOff);
onBeforeUnmount(callOff);

// The pack's kicker and mark over a campaign's title, by campaign id: none without a pack, or in unbranded mode.
const heads = computed(
    () => new Map(campaigns.value.map((campaign) => [campaign.id, missionPresentationLogic.head(campaign.id, locale.value)]))
);
const headOf = (campaign: SingleplayerCampaign) => heads.value.get(campaign.id) ?? {};

// Escape leaves for the main menu, as the button beside its key hint does.
const toMainMenu = () => router.push("/play/menu");
useScreenKeys({ Escape: () => void toMainMenu() });

const started = (campaign: SingleplayerCampaign) => isUnderWay(campaign) || singleplayerLogic.campaignCompleted(campaign);
const nextTitle = (campaign: SingleplayerCampaign) => {
    const next = openingEntry(campaign);
    return next ? text(next.titleKey, ...next.language) : "";
};

// The campaign the player is asked to start over, as it can't be played with the save it has.
const startingOver = ref<SingleplayerCampaign>();
async function openCampaign(campaign: SingleplayerCampaign) {
    // Read again first, so a save that can be read by now isn't offered to be deleted.
    if (singleplayerLogic.saveUnusable("campaign", campaign)) await singleplayerLogic.loadSaves();
    if (singleplayerLogic.campaignSaveProblem(campaign)) startingOver.value = campaign;
    else open(campaign);
}

const warning = (campaign: SingleplayerCampaign) => {
    const saveProblem = singleplayerLogic.campaignSaveProblem(campaign);
    if (saveProblem) return t(saveProblem);
    const reason = singleplayerLogic.campaignUnplayable(campaign);
    if (!reason) return undefined;
    const { key, params } = singleplayerLogic.unplayableText(reason);
    return t(key, params);
};
</script>

<style lang="scss" scoped>
// Declared as a number, so it can be moved from one value to another rather than only switched.
@property --_arrived {
    syntax: "<number>";
    inherits: true;
    initial-value: 1;
}

.campaign-select {
    // Where the dividing line crosses the middle of the screen, and how far it leans either side of that point at the
    // top and bottom edges.
    --_split: calc(var(--campaign-select-split) * 100vw);
    --_lean: calc(tan(var(--campaign-upcoming-seam-angle)) * 50vh);
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-top: var(--campaign-select-top);
    background: var(--campaign-select-scrim);
}

.heading {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--campaign-select-heading-gap);
    text-align: center;
    .kicker {
        color: var(--campaign-select-heading-kicker);
    }
}

// After a skip, the way back to the tutorial offer: small, under the heading.
.tutorial-again {
    margin-top: var(--campaign-select-gap);
    padding: 0;
    border: 0;
    background: none;
    font-family: var(--campaign-kicker-font);
    font-size: var(--campaign-kicker-size);
    letter-spacing: var(--campaign-kicker-tracking);
    text-transform: uppercase;
    color: var(--campaign-kicker);
    cursor: pointer;
    &:hover {
        color: var(--campaign-accent);
    }
}

.kicker {
    font-family: var(--campaign-select-kicker-font);
    font-size: var(--campaign-select-kicker-size);
    font-weight: var(--campaign-select-kicker-weight);
    letter-spacing: var(--campaign-select-kicker-tracking);
    text-transform: uppercase;
    color: var(--campaign-kicker);
}

.title {
    margin: 0;
    font-family: var(--campaign-select-title-font);
    font-size: var(--campaign-select-title-size);
    font-weight: var(--campaign-title-weight);
    color: var(--campaign-title);
}

// The line an offer comes down, slanted, through the middle of the screen.
.rail {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    width: var(--tutorial-rail-width);
    background: var(--tutorial-rail);
    transform: rotate(var(--tutorial-rail-angle));
    pointer-events: none;
}

.offer {
    position: absolute;
    z-index: 1;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
}

// Down the rail from above the screen, and out of the bottom along it, quicker.
.rail-enter-active {
    transition: transform var(--tutorial-rail-in) ease-out;
}
.rail-leave-active {
    transition: transform var(--tutorial-rail-out) ease-in;
}
.rail-enter-from {
    transform: translate(calc(-50% + tan(var(--tutorial-rail-angle)) * 100vh), calc(-50% - 100vh));
}
.rail-leave-to {
    transform: translate(calc(-50% - tan(var(--tutorial-rail-angle)) * 100vh), calc(-50% + 100vh));
}

// The campaigns' blocks stand in the bottom corners, clear of the way back to the main menu below them.
.campaigns {
    flex: 1;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    align-self: stretch;
    gap: var(--campaign-select-gap);
    padding: 0 var(--campaign-select-block-right) var(--campaign-select-block-bottom) var(--campaign-select-block-left);
}

// The campaigns come in from their own side, one after another.
.campaign {
    animation: campaign-in var(--campaign-slide-in) ease-out both;
    animation-delay: calc(var(--slide-order) * var(--campaign-slide-stagger));
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--campaign-select-block-gap);
    // The block's own width, narrower only when two campaigns share a window too small for both.
    width: var(--campaign-select-block-width);
    min-width: 0;
    // A second campaign stands at the right, its mark after its kicker.
    &:nth-child(even) {
        align-items: flex-end;
        text-align: right;
        .head {
            flex-direction: row-reverse;
        }
    }
    &.unplayable .name,
    &.unplayable .pitch {
        color: var(--campaign-muted);
    }
}

.art {
    display: grid;
    place-items: center;
    width: var(--campaign-select-art-width);
    aspect-ratio: var(--campaign-select-art-ratio);
    background-size: cover;
    background-position: center;
    img {
        max-width: 60%;
        max-height: 60%;
    }
}

// The pack's mark, then its kicker.
.campaign .head {
    display: flex;
    align-items: center;
    gap: var(--campaign-select-block-gap);
    max-width: 100%;
    .kicker {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .mark {
        flex: none;
        width: var(--campaign-select-mark-size);
        height: var(--campaign-select-mark-size);
        object-fit: contain;
    }
}

.campaign .name,
.campaign .pitch {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
}

// A title may run wider than the rest of the block, up to a limit, before it takes a second line.
.campaign .name {
    flex: none;
    width: max-content;
    max-width: var(--campaign-select-name-width);
}

.name {
    margin: 0;
    -webkit-line-clamp: var(--campaign-select-name-lines);
    line-clamp: var(--campaign-select-name-lines);
    font-family: var(--campaign-select-name-font);
    font-size: var(--campaign-select-name-size);
    font-weight: var(--campaign-title-weight);
    line-height: var(--campaign-select-name-line);
    color: var(--campaign-title);
}

.pitch {
    margin: 0;
    -webkit-line-clamp: var(--campaign-select-pitch-lines);
    line-clamp: var(--campaign-select-pitch-lines);
    font-size: var(--campaign-body-size);
    line-height: var(--campaign-select-pitch-line);
    color: var(--campaign-body);
}

.status {
    margin: 0;
    font-size: var(--campaign-small-size);
    font-weight: var(--campaign-select-status-weight);
    color: var(--campaign-select-status);
    &.warning {
        // Long reasons (every missing engine and game) are cut to a few lines; the briefing says it in full.
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: var(--campaign-warning-lines);
        line-clamp: var(--campaign-warning-lines);
        overflow: hidden;
        color: var(--campaign-warning);
    }
}

@keyframes campaign-in {
    from {
        opacity: 0;
        transform: translateX(calc(var(--slide-from) * var(--campaign-slide-distance)));
    }
}

.note {
    color: var(--campaign-warning);
}

// The way back: plain words in the bottom left corner, with the key that does the same beside them.
.main-menu {
    position: absolute;
    left: var(--campaign-select-menu-left);
    bottom: var(--campaign-select-menu-bottom);
    display: flex;
    align-items: center;
    gap: var(--campaign-select-menu-gap);
    button {
        padding: 0;
        border: 0;
        background: none;
        color: var(--campaign-select-menu);
        font-family: var(--campaign-select-menu-font);
        font-size: var(--campaign-select-menu-size);
        font-weight: var(--campaign-select-menu-weight);
        letter-spacing: var(--campaign-select-menu-tracking);
        text-transform: uppercase;
        cursor: pointer;
        &:hover,
        &:focus-visible {
            color: var(--campaign-select-menu-hover);
        }
    }
}

// The rest of the screen from the dividing line on. The line leans, and nothing is drawn along it: what fills the
// box comes in across a soft band on the line, through a mask that runs across it, so the darkening, the greying and
// the blur of the scene all fade in together. The box starts far enough left of where the line meets the bottom of the
// screen to hold the whole band. Behind the screen's own parts, and nothing in it takes the pointer.
.upcoming-layer {
    // How far the layer has come up, 0 to 1, and out of that how far its bright threads have and how far the rest
    // of it has: the threads are there first, and the body gathers round them.
    --_arrived: 1;
    --_threads: clamp(0, var(--_arrived) / 0.5, 1);
    --_body: clamp(0, (var(--_arrived) - 0.3) / 0.7, 1);
    --_soft: var(--campaign-upcoming-seam-soft);
    // Across the line, from the box's top left corner (where the mask's run starts) to the line.
    --_at: calc(sin(var(--campaign-upcoming-seam-angle)) * 100vh + cos(var(--campaign-upcoming-seam-angle)) * var(--_soft));
    position: absolute;
    z-index: -1;
    top: 0;
    right: 0;
    bottom: 0;
    left: calc(var(--_split) - var(--_lean) - var(--_soft));
    pointer-events: none;
    .picture,
    .fill {
        position: absolute;
        inset: 0;
        mask-image: linear-gradient(
            calc(90deg + var(--campaign-upcoming-seam-angle)),
            transparent calc(var(--_at) - var(--_soft) / 2),
            #000 calc(var(--_at) + var(--_soft) / 2)
        );
    }
    // The pack's picture for this part, in place of the scene: the fill above treats it as it would the scene.
    .picture {
        width: 100%;
        height: 100%;
        object-fit: var(--campaign-upcoming-picture-fit);
        object-position: var(--campaign-upcoming-picture-position);
        opacity: var(--_body);
    }
    .fill {
        background: var(--campaign-upcoming-layer-fill);
        backdrop-filter: var(--campaign-upcoming-layer-backdrop);
        opacity: var(--_body);
    }
    // A padlock over the upper part, centred between the line and the right edge, above the campaign's block. It keeps
    // its height above the bottom of the screen, as the block does, down to a least distance from the top. It goes
    // with the layer.
    .badge {
        position: absolute;
        top: max(var(--campaign-upcoming-badge-top), 100vh - var(--campaign-upcoming-badge-height));
        right: calc((100vw - var(--_split) - var(--campaign-upcoming-badge-size)) / 2);
        width: var(--campaign-upcoming-badge-size);
        height: var(--campaign-upcoming-badge-size);
        color: var(--campaign-upcoming-badge);
        opacity: var(--_body);
    }
}

// With the pack's burn texture, the region is filled with smoke rather than a plain fade, as the action button is:
// several layers of the burn and smoke textures, each at its own size, strength and blend, swaying, turning and
// growing slowly on periods of their own so they interweave and never line up the same way twice. They are drained
// of colour together, and thin out towards the line, so the scene shows through between the wisps there and the
// smoke builds up to the right. Under them the scene's blur and greying come in the smoke's shapes too: the fill's
// mask adds the textures' lightness to a weak plain fade, which is only the floor. The layers move by translate,
// rotate, scale and opacity alone, which the compositor runs; nothing that has to be painted again changes.
.upcoming-layer.burnt {
    --_reach: var(--campaign-upcoming-smoke-reach);
    .picture,
    .fill {
        mask-image:
            linear-gradient(
                calc(90deg + var(--campaign-upcoming-seam-angle)),
                transparent calc(var(--_at) - var(--_soft) / 2),
                rgb(0 0 0 / var(--campaign-upcoming-smoke-floor)) calc(var(--_at) + var(--_soft) / 2)
            ),
            linear-gradient(
                calc(90deg + var(--campaign-upcoming-seam-angle)),
                transparent calc(var(--_at) - var(--_soft) / 2),
                #000 calc(var(--_at) + var(--_reach))
            ),
            var(--_burn-image), var(--_smoke-image);
        mask-mode: alpha, alpha, luminance, luminance;
        mask-size:
            100% 100%,
            100% 100%,
            var(--campaign-upcoming-smoke-blur-a-tile) var(--campaign-upcoming-smoke-blur-a-tile),
            var(--campaign-upcoming-smoke-blur-b-tile) var(--campaign-upcoming-smoke-blur-b-tile);
        mask-repeat: no-repeat, no-repeat, repeat, repeat;
        mask-composite: add, intersect, add;
    }
    // The moving layers, and the calm behind the words, both thinning out towards the line, so neither shows an edge
    // where the region's box starts.
    .smoke,
    .hush {
        position: absolute;
        inset: 0;
        mask-image: linear-gradient(
            calc(90deg + var(--campaign-upcoming-seam-angle)),
            transparent calc(var(--_at) - var(--_soft) / 2),
            #000 calc(var(--_at) + var(--_reach))
        );
    }
    // The box stays put: its fade and its greying hold still while the layers move inside it, and it clips them to
    // the region.
    // It comes up out of its own shapes: the textures' lightness lets its threads through first, over-bright, and
    // then the rest of it, as they cool to what they are. Nothing of it moves for this.
    .smoke {
        overflow: clip;
        filter: var(--campaign-upcoming-smoke-filter) contrast(calc(1 + var(--campaign-upcoming-smoke-heat) * (1 - var(--_arrived))))
            brightness(calc(1 + var(--campaign-upcoming-smoke-heat) * (1 - var(--_arrived))));
        mask-image:
            linear-gradient(
                calc(90deg + var(--campaign-upcoming-seam-angle)),
                transparent calc(var(--_at) - var(--_soft) / 2),
                #000 calc(var(--_at) + var(--_reach))
            ),
            linear-gradient(rgb(0 0 0 / var(--_body)) 0 0), linear-gradient(rgb(0 0 0 / var(--_threads)) 0 0), var(--_smoke-image),
            var(--_burn-image);
        mask-mode: alpha, alpha, alpha, luminance, luminance;
        mask-size:
            100% 100%,
            100% 100%,
            100% 100%,
            var(--campaign-upcoming-smoke-b-tile) var(--campaign-upcoming-smoke-b-tile),
            var(--campaign-upcoming-smoke-c-tile) var(--campaign-upcoming-smoke-c-tile);
        mask-repeat: no-repeat, no-repeat, no-repeat, repeat, repeat;
        mask-composite: intersect, add, intersect, add, add;
        > span {
            position: absolute;
            inset: calc(-1 * var(--campaign-upcoming-smoke-margin));
            background-image: var(--_image);
            background-size: var(--_tile) var(--_tile);
            mix-blend-mode: var(--_blend);
            opacity: var(--_opacity);
            animation:
                campaign-upcoming-smoke-sway var(--_sway-time) ease-in-out infinite alternate,
                campaign-upcoming-smoke-turn var(--_turn-time) ease-in-out infinite alternate,
                campaign-upcoming-smoke-grow var(--_grow-time) ease-in-out infinite alternate,
                campaign-upcoming-smoke-pulse var(--_pulse-time) ease-in-out infinite alternate;
        }
        @each $layer, $texture in (a: burn, b: smoke, c: burn, d: smoke) {
            .smoke-#{$layer} {
                --_image: var(--_#{$texture}-image);
                --_tile: var(--campaign-upcoming-smoke-#{$layer}-tile);
                --_blend: var(--campaign-upcoming-smoke-#{$layer}-blend);
                --_opacity: var(--campaign-upcoming-smoke-#{$layer}-opacity);
                --_sway: var(--campaign-upcoming-smoke-#{$layer}-sway);
                --_turn: var(--campaign-upcoming-smoke-#{$layer}-turn);
                --_grow: var(--campaign-upcoming-smoke-#{$layer}-grow);
                --_pulse: var(--campaign-upcoming-smoke-#{$layer}-pulse);
                --_sway-time: var(--campaign-upcoming-smoke-#{$layer}-sway-time);
                --_turn-time: var(--campaign-upcoming-smoke-#{$layer}-turn-time);
                --_grow-time: var(--campaign-upcoming-smoke-#{$layer}-grow-time);
                --_pulse-time: var(--campaign-upcoming-smoke-#{$layer}-pulse-time);
            }
        }
    }
    // Calmer and darker behind the campaign's words, so they stay easy to read over the smoke.
    .hush {
        background: radial-gradient(
            var(--campaign-upcoming-hush-size) at calc(100% - var(--campaign-upcoming-right) - var(--campaign-upcoming-width) / 2)
                calc(100% - var(--campaign-upcoming-bottom) - var(--campaign-upcoming-hush-lift)),
            var(--campaign-upcoming-hush),
            transparent
        );
        opacity: var(--_body);
    }
}

// Each track moves one of the separate translate, rotate and scale properties, or opacity, so a layer's tracks run
// side by side on periods of their own, out and back.
@keyframes campaign-upcoming-smoke-sway {
    to {
        translate: var(--_sway);
    }
}

@keyframes campaign-upcoming-smoke-turn {
    from {
        rotate: calc(-1 * var(--_turn));
    }
    to {
        rotate: var(--_turn);
    }
}

@keyframes campaign-upcoming-smoke-grow {
    to {
        scale: var(--_grow);
    }
}

@keyframes campaign-upcoming-smoke-pulse {
    to {
        opacity: calc(var(--_opacity) * var(--_pulse));
    }
}

@media (prefers-reduced-motion: reduce) {
    .upcoming-layer.burnt .smoke > span {
        animation: none;
    }
}

// In a window under 900 px tall the padlock would run into the campaign's block below it, so it is not drawn. The
// height is written here because a media query cannot read a custom property.
@media (max-height: 899px) {
    .upcoming-layer .badge {
        display: none;
    }
}

// The layer comes up where it stands, and dissolves there when the campaign on the left is opened.
.arrive-enter-active {
    transition: --_arrived var(--campaign-upcoming-arrive) var(--campaign-upcoming-arrive-easing);
}
.arrive-leave-active {
    transition: --_arrived var(--campaign-upcoming-leave) ease-in;
}
.arrive-enter-from,
.arrive-leave-to {
    --_arrived: 0;
}
// The campaign that is not ready yet: a column at the bottom right, on the layer, its parts against the right edge.
.upcoming {
    position: absolute;
    right: var(--campaign-upcoming-right);
    bottom: var(--campaign-upcoming-bottom);
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--campaign-upcoming-gap);
    // Its own width, or less in a window too narrow for it: it stays clear of the dividing line.
    width: min(var(--campaign-upcoming-width), 100vw - var(--_split) - var(--campaign-upcoming-right) - var(--campaign-upcoming-clearance));
    text-align: right;
    // In from its own side after the campaign on the left, as a second campaign would come.
    --slide-from: 1;
    animation: campaign-in var(--campaign-upcoming-enter) ease-out var(--campaign-slide-stagger) both;
    // It goes as the layer does, its text fading on the way.
    &.leaving {
        animation: upcoming-out var(--campaign-upcoming-leave) ease-in both;
    }
    .head {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: var(--campaign-upcoming-gap);
        max-width: 100%;
    }
    .kicker {
        overflow: hidden;
        font-size: var(--campaign-upcoming-kicker-size);
        font-weight: var(--campaign-upcoming-kicker-weight);
        text-overflow: ellipsis;
        text-transform: uppercase;
        white-space: nowrap;
        color: var(--campaign-upcoming-kicker);
    }
    .mark {
        flex: none;
        width: var(--campaign-upcoming-mark-size);
        height: var(--campaign-upcoming-mark-size);
        object-fit: contain;
    }
    .name,
    .pitch,
    .status {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        overflow: hidden;
        overflow-wrap: anywhere;
    }
    .name {
        -webkit-line-clamp: var(--campaign-upcoming-title-lines);
        line-clamp: var(--campaign-upcoming-title-lines);
        font-family: var(--campaign-upcoming-title-font);
        font-size: var(--campaign-upcoming-title-size);
        font-weight: var(--campaign-title-weight);
        line-height: var(--campaign-upcoming-title-line);
        color: var(--campaign-upcoming-title);
    }
    .pitch {
        -webkit-line-clamp: var(--campaign-upcoming-pitch-lines);
        line-clamp: var(--campaign-upcoming-pitch-lines);
        line-height: var(--campaign-upcoming-pitch-line);
        color: var(--campaign-upcoming-pitch);
        opacity: var(--campaign-upcoming-pitch-opacity);
    }
    // The padlock goes with the first line of the words, also when they take two.
    .status {
        -webkit-line-clamp: var(--campaign-warning-lines);
        line-clamp: var(--campaign-warning-lines);
        font-weight: var(--campaign-upcoming-status-weight);
        color: var(--campaign-upcoming-status);
        .lock {
            display: inline-block;
            margin-inline-end: var(--campaign-upcoming-status-gap);
            width: var(--campaign-upcoming-status-lock-size);
            height: var(--campaign-upcoming-status-lock-size);
            vertical-align: -0.125em;
        }
    }
}

// Not a button to press: it only says, in the place and shape of one, that there is nothing to start yet.
.locked {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--campaign-upcoming-button-gap);
    max-width: 100%;
    height: var(--campaign-action-height);
    padding: 0 var(--campaign-upcoming-button-pad-x);
    border: var(--campaign-button-edge-width) solid var(--campaign-upcoming-button-edge);
    background: var(--campaign-upcoming-button-fill);
    color: var(--campaign-upcoming-button-label);
    font-family: var(--campaign-button-font);
    font-size: var(--campaign-upcoming-button-size);
    font-weight: var(--campaign-action-weight);
    letter-spacing: var(--campaign-upcoming-button-tracking);
    text-transform: uppercase;
    opacity: var(--campaign-upcoming-button-opacity);
    cursor: default;
    span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .lock {
        flex: none;
        width: var(--campaign-upcoming-button-lock-size);
        height: var(--campaign-upcoming-button-lock-size);
    }
}

@keyframes upcoming-out {
    to {
        opacity: 0;
        transform: translateX(var(--campaign-slide-distance));
    }
}

@media (prefers-reduced-motion: reduce) {
    .arrive-enter-active,
    .arrive-leave-active {
        transition-duration: 0s;
    }
    .upcoming.leaving {
        animation-duration: 0s;
    }
}
</style>
