// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { spawn } from "child_process";

export class GitError extends Error {
    constructor(
        message: string,
        readonly code: number | null,
        readonly stderr: string
    ) {
        super(message);
        this.name = "GitError";
    }
}

export class GitMissingError extends Error {
    constructor(cause: unknown) {
        super(`git not found: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
        this.name = "GitMissingError";
    }
}

export type GitRun = { stdout: string; stderr: string };

export type GitOptions = {
    cwd?: string;
    input?: string;
    // Each line git prints on stderr, progress lines included (git ends those with \r).
    onLine?: (line: string) => void;
};

export type Git = (args: string[], options?: GitOptions) => Promise<GitRun>;

// Git ends after this long without output, such as a sign-in window nobody answers.
export const GIT_IDLE_TIMEOUT_MS = 10 * 60 * 1000;

// The system git, so its sign-in (Git Credential Manager) covers private repositories.
export const systemGit: Git = (args, options = {}) =>
    new Promise((resolve, reject) => {
        const child = spawn("git", args, {
            cwd: options.cwd,
            windowsHide: true,
            // No terminal to answer in; a credential helper may still open its own window.
            env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
        });
        let stdout = "";
        let stderr = "";
        let pending = "";
        let idle: NodeJS.Timeout | undefined;
        const resetIdle = () => {
            clearTimeout(idle);
            idle = setTimeout(() => child.kill(), GIT_IDLE_TIMEOUT_MS);
        };
        resetIdle();
        child.stdout.on("data", (chunk: Buffer) => {
            resetIdle();
            stdout += chunk.toString();
        });
        child.stderr.on("data", (chunk: Buffer) => {
            resetIdle();
            const text = chunk.toString();
            stderr += text;
            if (!options.onLine) return;
            const parts = (pending + text).split(/[\r\n]+/);
            pending = parts.pop() ?? "";
            for (const line of parts) if (line.trim()) options.onLine(line.trim());
        });
        child.on("error", (err: NodeJS.ErrnoException) => {
            clearTimeout(idle);
            reject(err.code === "ENOENT" ? new GitMissingError(err) : err);
        });
        child.on("close", (code) => {
            clearTimeout(idle);
            if (code === 0) resolve({ stdout, stderr });
            else reject(new GitError(`git ${args[0]} exited with ${code}: ${stderr.trim().split("\n").pop() ?? ""}`, code, stderr));
        });
        child.stdin.end(options.input ?? "");
    });
