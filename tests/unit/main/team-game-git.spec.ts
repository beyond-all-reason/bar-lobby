// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { EventEmitter } from "events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { spawn, child } = vi.hoisted(() => ({ spawn: vi.fn(), child: { current: undefined as FakeChild | undefined } }));

type FakeChild = EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; stdin: EventEmitter & { end: () => void } };

vi.mock("child_process", () => ({ spawn }));

import { git, GitError, GitMissingError } from "@main/team-game/git";

beforeEach(() => {
    spawn.mockReset().mockImplementation(() => {
        const fake = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: Object.assign(new EventEmitter(), { end: vi.fn() }) });
        child.current = fake;
        return fake;
    });
});

describe("git", () => {
    it("never waits for a sign-in, names the folder with -C, and returns stdout", async () => {
        const run = git(["log"], { cwd: "/games/BAR-team.sdd" });
        child.current!.stdout.emit("data", Buffer.from("abc\n"));
        child.current!.emit("close", 0);

        expect(await run).toBe("abc\n");
        const [, args, options] = spawn.mock.calls[0];
        expect(args.slice(0, 2)).toEqual(["-C", "/games/BAR-team.sdd"]);
        expect(args.slice(-1)).toEqual(["log"]);
        expect(options.cwd).toBeUndefined();
        expect(args).toContain("http.version=HTTP/1.1");
        // A first clone is silent while the server compresses, which can take minutes.
        expect(args).toContain("http.lowSpeedTime=600");
        expect(options.env).toMatchObject({ GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" });
    });

    it("splits progress into lines, across chunks", async () => {
        const lines: string[] = [];
        const run = git(["fetch"], { onLine: (line) => lines.push(line) });
        child.current!.stderr.emit("data", Buffer.from("Receiving 10%\rRecei"));
        child.current!.stderr.emit("data", Buffer.from("ving 20%\r\n"));
        child.current!.emit("close", 0);
        await run;

        expect(lines).toEqual(["Receiving 10%", "Receiving 20%"]);
    });

    it("fails with git's last line, or as missing when git cannot start", async () => {
        const failed = git(["clone"]);
        child.current!.stderr.emit("data", Buffer.from("Cloning\nfatal: repository not found\n"));
        child.current!.emit("close", 128);
        await expect(failed).rejects.toEqual(new GitError("git clone exited with 128: fatal: repository not found"));

        const broken = git(["clone"]);
        child.current!.stderr.emit("data", Buffer.from("error: RPC failed; curl 92 HTTP/2 stream 5 was not closed cleanly\nfatal: early EOF\nfatal: fetch-pack: invalid index-pack output\n"));
        child.current!.emit("close", 128);
        await expect(broken).rejects.toEqual(
            new GitError("git clone exited with 128: error: RPC failed; curl 92 HTTP/2 stream 5 was not closed cleanly fatal: early EOF fatal: fetch-pack: invalid index-pack output")
        );

        const missing = git(["clone"]);
        child.current!.emit("error", Object.assign(new Error("spawn git ENOENT"), { code: "ENOENT" }));
        await expect(missing).rejects.toBeInstanceOf(GitMissingError);
    });

    it("fails as git did, not on the broken pipe, when git exits before reading its input", async () => {
        const run = git(["credential", "fill"], { input: "protocol=https\n\n" });
        // An EventEmitter throws an error event that has no listener.
        child.current!.stdin.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" }));
        child.current!.emit("close", 1);

        await expect(run).rejects.toBeInstanceOf(GitError);
    });
});
