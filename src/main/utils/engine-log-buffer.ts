// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { StringDecoder } from "node:string_decoder";

export const ENGINE_LOG_NAME = "[RECOIL ENGINE]";
// stacktrace_translator anchors its patterns at the start of a line, so each message starts on its own line.
export const ENGINE_LOG_SEPARATOR = "\n";

// Past this many characters without a newline, the held text is logged as a line of its own, so output
// that never ends a line (a "\r"-only progress line, say) neither grows without bound nor stays unlogged.
export const MAX_PENDING_LINE_LENGTH = 64 * 1024;

/**
 * Buffers chunked UTF-8 stdout/stderr output into complete lines so log prefixes
 * are never inserted mid-line (for example inside engine crash stacktraces).
 */
export class EngineLogBuffer {
    private readonly decoder = new StringDecoder("utf8");
    private pending = "";

    public push(chunk: Buffer | string): string[] {
        const text = typeof chunk === "string" ? chunk : this.decoder.write(chunk);
        const parts = (this.pending + text).split("\n");
        this.pending = parts.pop() ?? "";
        if (this.pending.length > MAX_PENDING_LINE_LENGTH) {
            parts.push(this.pending);
            this.pending = "";
        }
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

/**
 * One engine output stream: writes each batch of complete lines as one log message and hands every line to
 * onLine, which also sees the unterminated tail when it is flushed.
 */
export class EngineLogStream {
    private readonly buffer = new EngineLogBuffer();

    constructor(
        private readonly write: (text: string) => void,
        private readonly onLine: (line: string) => void = () => {}
    ) {}

    public push(chunk: Buffer | string) {
        const lines = this.buffer.push(chunk);
        if (lines.length > 0) this.write(lines.join("\n"));
        for (const line of lines) this.onLine(line);
    }

    public currentLine(): string {
        return this.buffer.currentLine();
    }

    public flush() {
        const remaining = this.buffer.flush();
        if (remaining === null) return;
        this.write(remaining);
        this.onLine(remaining);
    }
}
