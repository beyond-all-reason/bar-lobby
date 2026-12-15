// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { spawn } from "child_process";

export class GitError extends Error {}

export class GitMissingError extends Error {}

export type GitOptions = {
    cwd?: string;
    input?: string;
    // Each line git prints on stderr; progress lines end in \r.
    onLine?: (line: string) => void;
};

// What went wrong: git's error lines, as its last one alone can hide the cause.
function failureOf(stderr: string) {
    const lines = stderr.split(/[\r\n]+/).map((line) => line.trim());
    const errors = lines.filter((line) => /^(error|fatal):/.test(line));

    return (errors.length ? errors.slice(-3) : lines.filter(Boolean).slice(-1)).join(" ");
}

// The system git, so its sign-in covers private repositories. Nothing may wait for input: there is no terminal,
// and a sign-in window is refused. A transfer silent for ten minutes fails: a first clone sends nothing while
// the server compresses the repository. The folder goes in -C, not cwd, where Windows would look for git.exe first.
export function git(args: string[], options: GitOptions = {}): Promise<string> {
    return new Promise((resolve, reject) => {
        const folder = options.cwd ? ["-C", options.cwd] : [];
        const child = spawn("git", [...folder, "-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=600", "-c", "http.version=HTTP/1.1", ...args], {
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
        child.on("error", (err: NodeJS.ErrnoException) => reject(err.code === "ENOENT" ? new GitMissingError(`git not found: ${err.message}`) : err));
        child.on("close", (code) => {
            if (code === 0) resolve(stdout);
            else reject(new GitError(`git ${args[0]} exited with ${code}: ${failureOf(stderr)}`));
        });
        // A git that exits or never starts before reading its input breaks the pipe; close or error reports it.
        child.stdin.on("error", () => {});
        child.stdin.end(options.input ?? "");
    });
}
