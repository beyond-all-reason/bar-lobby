// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

export type GameLaunchAction = "startBattle" | "launchScript" | "watchReplay";

// One-off moments logic reports to the screen, named for what happened. Presentation decides what each looks like.
export interface Ui {
    matchWaiting(): void;
    queuesJoined(): void;
    queueListFailed(): void;
    userSubscribeFailed(): void;
    userUnsubscribeFailed(): void;
    friendListFailed(): void;
    contentDownloadFailed(): void;
    contentRemovalFailed(): void;
    gameDownloadFailed(): void;
    gameLaunchFailed(action: GameLaunchAction): void;
    mapDownloadFailed(): void;
    botOptionsNotApplied(): void;
    battleContentRequired(): void;
}

let implementation: Ui | undefined;

export function provideUi(ui: Ui) {
    implementation = ui;
}

function provided(): Ui | undefined {
    if (!implementation) {
        console.warn("A ui moment was reported before provideUi was called, so nothing shows for it.");
    }

    return implementation;
}

export const ui: Ui = {
    matchWaiting: () => provided()?.matchWaiting(),
    queuesJoined: () => provided()?.queuesJoined(),
    queueListFailed: () => provided()?.queueListFailed(),
    userSubscribeFailed: () => provided()?.userSubscribeFailed(),
    userUnsubscribeFailed: () => provided()?.userUnsubscribeFailed(),
    friendListFailed: () => provided()?.friendListFailed(),
    contentDownloadFailed: () => provided()?.contentDownloadFailed(),
    contentRemovalFailed: () => provided()?.contentRemovalFailed(),
    gameDownloadFailed: () => provided()?.gameDownloadFailed(),
    gameLaunchFailed: (action) => provided()?.gameLaunchFailed(action),
    mapDownloadFailed: () => provided()?.mapDownloadFailed(),
    botOptionsNotApplied: () => provided()?.botOptionsNotApplied(),
    battleContentRequired: () => provided()?.battleContentRequired(),
};
