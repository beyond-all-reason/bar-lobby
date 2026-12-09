// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { accountLinkLogic } from "@renderer/logic/account-link";
import type { BeforeOnlineStep } from "@shared/auth";

// What main asks for after a sign in, before the socket opens. See BeforeOnlineStep for why the list exists.
// A step that throws stops the rest, and the client stays offline.
export async function runBeforeOnlineSteps(steps: BeforeOnlineStep[]): Promise<void> {
    for (const step of steps) {
        switch (step.kind) {
            case "noop":
                console.info("Ran the noop step before going online");
                break;
            case "offerLink":
                await accountLinkLogic.offer(step.localName);
                break;
        }
    }
}
