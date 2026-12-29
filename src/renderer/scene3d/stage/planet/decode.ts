// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Decoding a planet's images off the main thread.
//
// Decoding a large image is already done in the background by the browser, but what follows is not: flipping it,
// shrinking it and cutting it up are done on whichever thread asked, and on the main thread each of those stops the
// frames for a tenth of a second or so. Asked for from a worker, they are done there, and the finished picture is
// moved to the page at no cost. Measured on a planet's five 8K and 6K files: one after another on the main thread
// took 1.6 s and lost 385 ms of frames; all at once in a worker took 0.65 s and lost none.
//
// One worker is enough: the decoding itself runs on the browser's own threads whichever thread asks.
//
// What the worker is given and what it may do is kept small on purpose. The page fetches each file and passes the
// bytes in; the worker is given no address and fetches nothing. It is the client's own script, loaded from the
// client's own files like any other, and takes one kind of message. If it cannot be started or stops working, the
// same steps run on the main thread instead, as they did before there was a worker.

import { closeDecoded, decodeImage } from "./decodeSteps";
import type { Decoded, DecodeWant } from "./decodeSteps";

export { closeDecoded } from "./decodeSteps";
export type { Decoded, DecodeWant, Strip } from "./decodeSteps";

export interface PlanetDecoder {
    /** Decode an image file. Whoever gets the result closes its bitmaps; see closeDecoded(). */
    decode(blob: Blob, want: DecodeWant): Promise<Decoded>;
    /** Stop the worker and give up what is waiting. Decodes asked for afterwards are refused. */
    dispose(): void;
}

interface Job {
    blob: Blob;
    want: DecodeWant;
    resolve(decoded: Decoded): void;
    reject(reason: unknown): void;
}

/** With no worker: the same steps on the main thread. For tests, and as what a failed worker falls back to. */
export const mainThreadDecoder: PlanetDecoder = { decode: decodeImage, dispose: () => undefined };

/**
 * A decoder with a worker of its own, started when first needed. At most `lanes` images are being decoded at once:
 * each is held whole while it is worked on (128 MB for an 8K one), so this bounds the memory in use at a time.
 */
export function makeDecoder(lanes = 4): PlanetDecoder {
    let worker: Worker | null = null;
    /** The worker could not be started or failed: from then on the main thread does the work. */
    let broken = false;
    let disposed = false;
    let asked = 0;
    const queue: Job[] = [];
    const running = new Map<number, Job>();

    function failed(reason: unknown): void {
        if (broken || disposed) return;
        broken = true;
        console.warn("The planet image worker is not available; images are decoded on the main thread instead.", reason);
        worker?.terminate();
        worker = null;
        // What it was working on is done again here.
        const lost = [...running.values()];
        running.clear();
        for (const job of lost) decodeImage(job.blob, job.want).then(job.resolve, job.reject);
        pump();
    }

    function start(): Worker | null {
        if (worker || broken) return worker;
        try {
            // The client's own script, built and served with the rest of it.
            worker = new Worker(new URL("./decode.worker.ts", import.meta.url), { type: "module" });
        } catch (error) {
            failed(error);
            return null;
        }
        worker.onerror = (event) => failed(event.message || "the worker stopped with an error");
        worker.onmessageerror = () => failed("a message from the worker could not be read");
        worker.onmessage = (event: MessageEvent<{ id: number; decoded?: Decoded; error?: string }>) => {
            const { id, decoded, error } = event.data;
            const job = running.get(id);
            running.delete(id);
            // An answer nobody is waiting for is closed, not left for the collector.
            if (!job) {
                if (decoded) closeDecoded(decoded);
            } else if (decoded) job.resolve(decoded);
            else job.reject(new Error(error ?? "The image could not be decoded."));
            pump();
        };
        return worker;
    }

    function pump(): void {
        while (!disposed && queue.length > 0 && running.size < lanes) {
            const job = queue.shift()!;
            const to = start();
            if (!to) {
                decodeImage(job.blob, job.want).then(job.resolve, job.reject);
                continue;
            }
            const id = ++asked;
            running.set(id, job);
            // A blob is handed over by reference; its bytes are not copied.
            to.postMessage({ id, blob: job.blob, want: job.want });
        }
    }

    return {
        decode(blob, want) {
            if (disposed) return Promise.reject(new Error("The planet image decoder has been closed."));
            return new Promise<Decoded>((resolve, reject) => {
                queue.push({ blob, want, resolve, reject });
                pump();
            });
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            // Stopping the worker frees whatever it held. Nothing it made has reached the page, so nothing leaks.
            worker?.terminate();
            worker = null;
            const closed = new Error("The planet image decoder was closed.");
            for (const job of [...queue, ...running.values()]) job.reject(closed);
            queue.length = 0;
            running.clear();
        },
    };
}
