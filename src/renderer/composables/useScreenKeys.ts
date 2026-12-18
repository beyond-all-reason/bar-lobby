// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { onActivated, onDeactivated, onScopeDispose } from "vue";
import { isAnyModalOpen } from "@renderer/composables/useModalStack";

/**
 * What a key does on a screen, by the key's name: "Space", "Escape", or a letter in capitals ("B"). An action that
 * gives false has not taken the key, and the press goes on to whoever else listens for it.
 */
export type ScreenKeys = Record<string, () => boolean | void>;

// Inputs that take no typing: a key pressed on one of these is not text.
const NOT_TYPED_IN = ["button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit"];

/** Whether typing goes somewhere: a key pressed then is text, not a command. */
function isTyping(): boolean {
    const focused = document.activeElement;
    if (focused instanceof HTMLInputElement) return !NOT_TYPED_IN.includes(focused.type);

    return focused instanceof HTMLTextAreaElement || focused instanceof HTMLSelectElement || (focused instanceof HTMLElement && focused.isContentEditable);
}

/** The key's name as ScreenKeys has it. A letter is the one typed; on a layout with no Latin letters, the key's place. */
function nameOf(event: KeyboardEvent): string {
    if (event.key === " ") return "Space";
    if (event.key.length !== 1) return event.key;
    const letter = event.key.toUpperCase();

    return letter >= "A" && letter <= "Z" ? letter : (/^Key([A-Z])$/.exec(event.code)?.[1] ?? letter);
}

// The screens with keys, each giving whether it took the one named, in the order they were set up. A part of a screen
// is set up after the screen it is in, so the last is the innermost.
const screens: ((name: string) => boolean)[] = [];

function onKeyDown(event: KeyboardEvent) {
    if (event.repeat || isAnyModalOpen.value || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || isTyping()) return;
    const name = nameOf(event);
    if (!screens.toReversed().some((take) => take(name))) return;
    event.preventDefault();
    event.stopPropagation();
}

/**
 * The keys of the screen that calls this, for as long as it is the one on show: from when it is mounted until it is
 * unmounted, and not while its view is kept alive off screen. A key is left alone while a modal is open over the
 * screen, while the player is typing in a field, when it is held down and repeats, and with Ctrl, Alt or Meta.
 *
 * Where a screen and a part of it both have an action for a key, the part is asked first: Escape closes a log before it
 * leaves the screen the log is on.
 *
 * A key that is taken goes no further, like a modal's Escape: the client's own bindings (Escape opens the exit
 * dialog) and a focused button's Space do not act on it as well.
 */
export function useScreenKeys(keys: ScreenKeys): void {
    let onShow = true;
    onActivated(() => (onShow = true));
    onDeactivated(() => (onShow = false));

    const take = (name: string) => onShow && Object.hasOwn(keys, name) && keys[name]() !== false;
    if (!screens.length) document.addEventListener("keydown", onKeyDown);
    screens.push(take);
    onScopeDispose(() => {
        screens.splice(screens.indexOf(take), 1);
        if (!screens.length) document.removeEventListener("keydown", onKeyDown);
    });
}
