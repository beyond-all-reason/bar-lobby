// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { StringDecoder } from "node:string_decoder";

/**
 * Buffers chunked UTF-8 stdout/stderr output into complete lines so log prefixes
 * are never inserted mid-line (for example inside engine crash stacktraces).
 */
export class EngineLogBuffer {
    private readonly decoder = new StringDecoder("utf8");
    private pending = "";

    public push(chunk: Buffer | string): string[] {
        const text = typeof chunk === "string" ? chunk : this.decoder.write(chunk);
        const combined = this.pending + text;
        const parts = combined.split("\n");
        this.pending = parts.pop() ?? "";
        return parts.map((line) => line.replace(/\r$/, ""));
    }

    public currentLine(): string {
        return this.pending.replace(/\r$/, "");
    }

    public flush(): string | null {
        const tail = this.pending + this.decoder.end();
        this.pending = "";
        const normalized = tail.replace(/\r$/, "");
        return normalized.length > 0 ? normalized : null;
    }
}
