// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LegalDocument, LegalDocumentId } from "@shared/legal";

const api = vi.hoisted(() => ({ getDocuments: vi.fn(), accept: vi.fn(), postpone: vi.fn() }));
const state = vi.hoisted(() => ({ language: "en" as string | null, engines: [{}] as unknown[], changeAssetsPath: true, steamApi: false }));
const link = vi.hoisted(() => ({ getStatus: vi.fn(), dismissPrompt: vi.fn(async () => ({ status: "success" })) }));
const login = vi.hoisted(() => vi.fn());

vi.mock("@renderer/api/auth", () => ({ accountLinkApi: link }));
vi.mock("@renderer/logic/connection", () => ({ connectionLogic: { login } }));
vi.mock("@renderer/store/connection.store", () => ({ connectionStore: { isAuthenticated: false } }));
vi.mock("@renderer/api/legal", () => ({ legalApi: api }));
vi.mock("@renderer/store/settings.store", () => ({ settingsStore: state }));
vi.mock("@renderer/store/infos.store", () => ({ infosStore: { features: state } }));
vi.mock("@renderer/store/engine.store", () => ({
    installedEngineVersions: {
        get value() {
            return state.engines;
        },
    },
}));
vi.mock("@renderer/audio/audio", () => ({ audioApi: { play: vi.fn() } }));
vi.mock("@renderer/components/setup/PreferencesStep.vue", () => ({ default: { template: "<div class='preferences' />" } }));
vi.mock("@renderer/components/setup/GameFolderStep.vue", () => ({ default: { template: "<div class='folder' />" } }));

const { firstLaunchLogic } = await import("@renderer/logic/first-launch");
const { initLegalLogic, legalLogic, OnlineDocumentsDeclinedError } = await import("@renderer/logic/legal");
const { legalActions, legalStore } = await import("@renderer/store/legal.store");
const { accountLinkActions } = await import("@renderer/store/account-link.store");
const { default: FirstLaunchWizard } = await import("@renderer/components/setup/FirstLaunchWizard.vue");
const { default: LegalText } = await import("@renderer/components/setup/LegalText.vue");

let documents: LegalDocument[];
const change = (id: LegalDocumentId, values: Partial<LegalDocument>) => {
    documents = documents.map((document) => (document.id === id ? { ...document, ...values } : document));

    return { status: "success", data: documents };
};
const labels = () => firstLaunchLogic.steps().map((step) => (step.kind === "document" ? step.id : step.kind));

beforeEach(async () => {
    vi.clearAllMocks();
    Object.assign(state, { language: "en", engines: [{}], changeAssetsPath: true, steamApi: false });
    link.getStatus.mockResolvedValue({ status: "success", data: { supported: true, linked: false, offered: false } });
    login.mockResolvedValue(undefined);
    accountLinkActions.set({ step: "idle" });
    documents = (["eula", "tos", "coc"] as const).map((id) => ({ id, version: "2", texts: { en: `# The ${id}` } }));
    api.getDocuments.mockImplementation(async () => ({ status: "success", data: documents }));
    api.accept.mockImplementation(async (id: LegalDocumentId, version: string) => change(id, { acceptedVersion: version }));
    api.postpone.mockImplementation(async (id: LegalDocumentId, version: string) => change(id, { postponedVersion: version }));
    await initLegalLogic();
});

const loaded = (values: Partial<LegalDocument>) => legalActions.loaded(documents.map((document) => ({ ...document, ...values })));

describe("first launch steps", () => {
    it("asks a new player everything, with the folder last", () => {
        Object.assign(state, { language: null, engines: [] });

        expect(labels()).toEqual(["preferences", "eula", "tos", "coc", "gameFolder"]);
    });

    it("asks nothing of a player who is up to date", () => {
        loaded({ acceptedVersion: "2" });

        expect(labels()).toEqual([]);
    });

    it("asks only for the document that has a new version", () => {
        legalActions.loaded(documents.map((document) => ({ ...document, acceptedVersion: document.id === "tos" ? "1" : "2" })));

        expect(labels()).toEqual(["tos"]);
    });

    it("leaves alone what was put off, until it has a new version, but never the EULA", () => {
        loaded({ postponedVersion: "2" });
        expect(labels()).toEqual(["eula"]);

        loaded({ postponedVersion: "1" });
        expect(labels()).toEqual(["eula", "tos", "coc"]);
    });

    it("signs a Steam player in after the documents, and only when there were some", () => {
        state.steamApi = true;
        expect(labels()).toEqual(["eula", "tos", "coc", "linkAccount"]);

        loaded({ acceptedVersion: "2" });
        expect(labels()).toEqual([]);
    });

    it("doesn't ask for a folder where it can't be changed", () => {
        Object.assign(state, { engines: [], changeAssetsPath: false });
        loaded({ acceptedVersion: "2" });

        expect(labels()).toEqual([]);
    });
});

describe("going online", () => {
    it("asks once however many are waiting, and goes ahead after the last acceptance", async () => {
        const waiting = [legalLogic.confirmForOnline(), legalLogic.confirmForOnline()];
        expect(legalStore.askingForOnline).toBe(true);

        await legalLogic.accept(documents[0], "en");
        await legalLogic.accept(documents[1], "en");
        expect(legalStore.askingForOnline).toBe(true);
        await legalLogic.accept(documents[2], "en");

        await expect(Promise.all(waiting)).resolves.toBeDefined();
        expect(legalStore.askingForOnline).toBe(false);
    });

    it("can be asked again after declining", async () => {
        const first = legalLogic.confirmForOnline();
        legalLogic.declineForOnline();
        await expect(first).rejects.toBeInstanceOf(OnlineDocumentsDeclinedError);

        void legalLogic.confirmForOnline().catch(() => {});
        expect(legalStore.askingForOnline).toBe(true);
        legalLogic.declineForOnline();
    });
});

describe("FirstLaunchWizard", () => {
    const open = () => mount(FirstLaunchWizard, { props: { steps: firstLaunchLogic.steps() }, global: { stubs: { Button: { template: "<button><slot /></button>" } } } });
    const click = async (wrapper: ReturnType<typeof open>, label: string) => {
        await wrapper
            .findAll("button")
            .find((button) => button.text() === label)!
            .trigger("click");
        await flushPromises();
    };

    it("goes through the documents, offering to put off only the ones for online", async () => {
        const wrapper = open();
        expect(wrapper.get("h1").text()).toBe("End User License Agreement");
        expect(wrapper.findAll("button").map((button) => button.text())).toEqual(["Quit to Desktop", "I Accept"]);

        await click(wrapper, "I Accept");
        expect(api.accept).toHaveBeenCalledWith("eula", "2", "en");
        expect(wrapper.get("h1").text()).toBe("Terms of Service");
        expect(wrapper.text()).toContain("Step 2 of 3");

        await click(wrapper, "Not Now");
        await click(wrapper, "I Accept");
        expect(api.postpone).toHaveBeenCalledWith("tos", "2");
        expect(wrapper.emitted("done")).toHaveLength(1);
    });

    it("says when a document has changed, but not on going back to one just accepted", async () => {
        loaded({ acceptedVersion: "1" });
        documents = [...(legalStore.documents as LegalDocument[])];
        const wrapper = open();
        expect(wrapper.text()).toContain("has changed since");

        await click(wrapper, "I Accept");
        await wrapper.get(".back").trigger("click");

        expect(wrapper.get("h1").text()).toBe("End User License Agreement");
        expect(wrapper.text()).not.toContain("has changed since");
    });

    describe("linking a BAR account on Steam", () => {
        const acceptAll = async () => {
            state.steamApi = true;
            const wrapper = open();
            for (let i = 0; i < 3; i++) await click(wrapper, "I Accept");

            return wrapper;
        };

        it("signs in once everything is accepted, then offers it", async () => {
            const wrapper = await acceptAll();

            expect(login).toHaveBeenCalledWith(false);
            expect(wrapper.text()).toContain("Already have a BAR account?");
            expect(wrapper.emitted("done")).toBeUndefined();

            await click(wrapper, "Skip");
            expect(link.dismissPrompt).toHaveBeenCalledOnce();
            expect(wrapper.emitted("done")).toHaveLength(1);
        });

        it("moves on after a link, and stays to try again after a failed one", async () => {
            const wrapper = await acceptAll();

            accountLinkActions.set({ step: "failed", message: "lobby.components.accountLink.error" });
            accountLinkActions.set({ step: "idle" });
            await flushPromises();
            expect(wrapper.emitted("done")).toBeUndefined();

            accountLinkActions.set({ step: "done" });
            await flushPromises();
            accountLinkActions.set({ step: "idle" });
            await flushPromises();
            expect(wrapper.emitted("done")).toHaveLength(1);
        });

        it.each([
            ["the server can't link", { supported: false, linked: false, offered: false }],
            ["it is linked already", { supported: true, linked: true, offered: true }],
            ["it was answered before", { supported: true, linked: false, offered: true }],
        ])("asks nothing when %s", async (_case, data) => {
            link.getStatus.mockResolvedValue({ status: "success", data });

            expect((await acceptAll()).emitted("done")).toHaveLength(1);
        });

        it("carries on when Steam can't sign in", async () => {
            vi.spyOn(console, "warn").mockImplementationOnce(() => {});
            login.mockRejectedValueOnce(new Error("offline"));

            expect((await acceptAll()).emitted("done")).toHaveLength(1);
            expect(link.getStatus).not.toHaveBeenCalled();
        });

        it("lets the player past a sign-in that doesn't answer", async () => {
            login.mockReturnValueOnce(new Promise(() => {}));
            const wrapper = await acceptAll();

            await click(wrapper, "Skip");
            expect(wrapper.emitted("done")).toHaveLength(1);
            // Never asked, so never answered either.
            expect(link.dismissPrompt).not.toHaveBeenCalled();
        });

        it("doesn't sign in when a document was put off", async () => {
            state.steamApi = true;
            const wrapper = open();
            await click(wrapper, "I Accept");
            await click(wrapper, "Not Now");
            await click(wrapper, "I Accept");

            expect(wrapper.emitted("done")).toHaveLength(1);
            expect(login).not.toHaveBeenCalled();
        });
    });

    it("stays on a document whose acceptance couldn't be saved", async () => {
        api.accept.mockResolvedValueOnce({ status: "failed", reason: "save_failed" });
        const wrapper = open();
        await click(wrapper, "I Accept");

        expect(wrapper.get("h1").text()).toBe("End User License Agreement");
        expect(wrapper.text()).toContain("couldn't be saved");
    });

    it("lets nobody past documents that didn't load, and carries on once they do", async () => {
        legalActions.loaded(undefined as unknown as LegalDocument[]);
        expect(labels()).toEqual(["documentsFailed"]);
        const wrapper = open();
        api.getDocuments.mockResolvedValueOnce({ status: "failed", reason: "load_failed" });
        await click(wrapper, "Retry");
        expect(wrapper.emitted("done")).toBeUndefined();

        await click(wrapper, "Retry");
        expect(wrapper.get("h1").text()).toBe("End User License Agreement");
    });
});

describe("LegalText", () => {
    it("keeps headings, tables and where a numbered list starts, and writes links out", () => {
        const source = "# Title\n\n4. Fourth\n\n| A |\n| --- |\n| b |\n\n[site](https://example.com) <script>alert(1)</script>";
        const html = mount(LegalText, { props: { source } }).html();

        expect(html).toContain("<h1>Title</h1>");
        expect(html).toContain('<ol start="4">');
        expect(html).toContain("<td>b</td>");
        expect(html).toContain("site (https://example.com)");
        expect(html).not.toMatch(/<a |<script/);
    });
});
