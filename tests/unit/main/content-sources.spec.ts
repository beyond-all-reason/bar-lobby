// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ net: { fetch: (...args: Parameters<typeof fetch>) => fetch(...args) } }));
vi.mock("@main/services/config.service", () => ({
    configService: {
        getConfig: () => ({ engineReleaseUrl: "https://example.invalid/api/engine" }),
    },
}));

const { getEngineReleaseInfo } = await import("@main/config/content-sources");

describe("getEngineReleaseInfo", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("returns the first matching engine release", async () => {
        const release = {
            filename: "spring_bar_2026.09.03.7z",
            springname: "2026.09.03",
            md5: "abc",
            category: "engine_windows64",
            version: "2026.09.03",
            path: "/engine",
            tags: [],
            size: 1234,
            timestamp: "2026-09-03T00:00:00Z",
            mirrors: ["https://example.invalid/spring_bar_2026.09.03.7z"],
        };
        const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify([release]), { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);

        const result = await getEngineReleaseInfo("2026.09.03");

        expect(result).toEqual(release);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const calledUrl = new URL(fetchMock.mock.calls[0][0] as string);
        expect(calledUrl.searchParams.get("springname")).toBe("2026.09.03");
    });

    it("throws on non-OK HTTP responses", async () => {
        vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 503, statusText: "Service Unavailable" })));

        await expect(getEngineReleaseInfo("2026.09.03")).rejects.toThrow("HTTP 503 Service Unavailable");
    });

    it("throws when no matching release is returned", async () => {
        vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify([]), { status: 200 })));

        await expect(getEngineReleaseInfo("2026.09.03")).rejects.toThrow("No engine release found for 2026.09.03");
    });

    it.each([null, { error: "rate limited" }])("throws a malformed-response error when the body is %j", async (body) => {
        vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body), { status: 200 })));

        await expect(getEngineReleaseInfo("2026.09.03")).rejects.toThrow("Malformed engine release info for 2026.09.03: expected an array");
    });
});
