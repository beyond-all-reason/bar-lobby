// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { spawn } from "child_process";
import fs from "fs";

export class GitError extends Error {}

export class GitMissingError extends Error {}

export type GitOptions = {
    cwd?: string;
    input?: string;
    // Each line git prints on stderr; progress lines end in \r.
    onLine?: (line: string) => void;
};

// The system git, so its sign-in covers private repositories. Nothing may wait for input: there is no terminal,
// a sign-in window is refused, and a transfer stalled for a minute fails.
export function git(args: string[], options: GitOptions = {}): Promise<string> {
    return new Promise((resolve, reject) => {
        const child = spawn("git", ["-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=60", ...args], {
            cwd: options.cwd,
            windowsHide: true,
            env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" },
        });
        let stdout = "";
        let stderr = "";
        let pending = "";
        child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
        child.stderr.on("data", (chunk: Buffer) => {
            stderr += chunk.toString();
            if (!options.onLine) return;
            const lines = (pending + chunk.toString()).split(/[\r\n]+/);
            pending = lines.pop() ?? "";
            for (const line of lines) if (line.trim()) options.onLine(line.trim());
        });
        // Node gives the same ENOENT for a missing cwd.
        child.on("error", (err: NodeJS.ErrnoException) => {
            const missing = err.code === "ENOENT" && (!options.cwd || fs.existsSync(options.cwd));
            reject(missing ? new GitMissingError(`git not found: ${err.message}`) : err);
        });
        child.on("close", (code) => {
            if (code === 0) resolve(stdout);
            else reject(new GitError(`git ${args[0]} exited with ${code}: ${stderr.trim().split("\n").pop() ?? ""}`));
        });
        child.stdin.end(options.input ?? "");
    });
}
