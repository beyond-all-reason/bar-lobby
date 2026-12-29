// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The decoding worker: see decode.ts. It is handed the bytes of an image file and hands back the decoded picture.
// It reads no addresses and fetches nothing: the page fetches the file and passes it in, so the worker reaches
// nothing the page did not give it. What it makes is moved to the page, not copied, and is then the page's to close.

import { closeDecoded, decodeImage } from "./decodeSteps";
import type { DecodeWant } from "./decodeSteps";

// The page's types have no worker scope, so the two things used are named here.
const scope = self as unknown as {
    onmessage: ((event: MessageEvent<unknown>) => void) | null;
    postMessage(message: unknown, transfer: Transferable[]): void;
};

const whole = (value: unknown, least: number) => typeof value === "number" && Number.isInteger(value) && value >= least && value <= 16384 * 16384;

/** The one kind of message taken: an image and what to make of it. Anything else is not answered. */
function asked(data: unknown): { id: number; blob: Blob; want: DecodeWant } | null {
    const message = data as { id?: unknown; blob?: unknown; want?: { limit?: unknown; stripPixels?: unknown; heights?: unknown; raw?: unknown } } | null;
    const want = message?.want;
    if (!message || typeof message.id !== "number" || !(message.blob instanceof Blob) || !want || !whole(want.limit, 1)) return null;
    if (want.stripPixels !== undefined && !whole(want.stripPixels, 1)) return null;
    if (want.raw !== undefined && typeof want.raw !== "boolean") return null;
    const heights = want.heights;
    if (heights !== undefined && !(Array.isArray(heights) && heights.length === 2 && whole(heights[0], 1) && whole(heights[1], 1) && heights[0] <= 4096 && heights[1] <= 4096)) return null;
    return { id: message.id, blob: message.blob, want: want as DecodeWant };
}

scope.onmessage = async (event) => {
    const request = asked(event.data);
    if (!request) return;
    try {
        const decoded = await decodeImage(request.blob, request.want);
        try {
            const moved: Transferable[] = decoded.strips.map((strip) => strip.bitmap);
            if (decoded.heights) moved.push(decoded.heights.data.buffer);
            scope.postMessage({ id: request.id, decoded }, moved);
        } catch (error) {
            // Not sent, so still held here.
            closeDecoded(decoded);
            throw error;
        }
    } catch (error) {
        scope.postMessage({ id: request.id, error: error instanceof Error ? error.message : String(error) }, []);
    }
};
