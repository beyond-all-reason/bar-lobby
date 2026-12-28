// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The camera rig's public face. Nothing under rig/ touches the DOM, Vue or three.js.

export * from "./types";
export { planMove } from "./move";
export { easingCurve, planCurve } from "./curves";
export { rushOver } from "./rush";
export { summariseMove, traceMove, type ProgressChannel, type Summary, type Trace, type TraceChannel } from "./trace";
export {
    FTL_SHOWS,
    START_SHOT,
    arrivalTurn,
    findBody,
    findStyle,
    ftlGone,
    ftlWindow,
    ignoredSettings,
    navigationOf,
    placeFrame,
    prepare,
    resolveShot,
    restOn,
    siteDirection,
    siteFrame,
    slowerFor,
    solidsOf,
    stillState,
    validate,
    worldPosition,
} from "./rig";
