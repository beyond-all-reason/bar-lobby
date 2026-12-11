// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { _electron as electron, ElectronApplication, Page } from "playwright";
import { fileURLToPath } from "node:url";
import { test, expect } from "@playwright/test";
import path from "node:path";

const { describe, beforeAll, afterAll } = test;

describe("Electron App", async () => {
    let electronApp: ElectronApplication;
    let mainWindow: Page;

    beforeAll(async () => {
        const __dirname = path.dirname(fileURLToPath(import.meta.url));

        const appDir = path.resolve(__dirname, "../../");
        const args = [appDir];

        if (process.env.CI) {
            args.unshift("--no-sandbox");
        }

        const started = Date.now();
        const note = (what: string) => console.log(`[e2e +${Date.now() - started}ms] ${what}`);

        electronApp = await electron.launch({ args });
        note("launched");

        // On CI the lobby's own output and the window's progress show where a slow or missing window got stuck.
        const watched = new WeakSet<Page>();
        const watch = (page: Page) => {
            if (!process.env.CI || watched.has(page)) return;
            watched.add(page);
            note(`watching window: ${page.url()}`);
            page.on("domcontentloaded", () => note("domcontentloaded"));
            page.on("load", () => note("load"));
            page.on("crash", () => note("renderer crashed"));
            page.on("close", () => note("window closed"));
            page.on("console", (message) => note(`console.${message.type()}: ${message.text()}`));
            page.on("pageerror", (error) => note(`page error: ${error.message}`));
        };
        if (process.env.CI) {
            electronApp.process().stdout?.on("data", (data) => note(`app: ${String(data).trimEnd()}`));
            electronApp.process().stderr?.on("data", (data) => note(`app stderr: ${String(data).trimEnd()}`));
            electronApp.on("window", watch);
            electronApp.windows().forEach(watch);
        }

        mainWindow = await electronApp.firstWindow();
        note(`first window: ${mainWindow.url()}`);
        watch(mainWindow);
    });

    afterAll(async () => {
        await electronApp.close();
    });

    test("run app", async () => {
        const title = await mainWindow.title();
        expect(title).toBeTruthy();
    });

    test("Main window state", async () => {
        function getWindowState() {
            return electronApp.evaluate(({ BrowserWindow }) => {
                const windows = BrowserWindow.getAllWindows();
                const targetMainWindow =
                    windows.find((w) => {
                        const url = w.webContents.getURL();
                        return url.includes("index.html") && !url.includes("splash");
                    }) || windows[windows.length - 1];

                if (!targetMainWindow) {
                    throw new Error("Could not find the main window process.");
                }

                return {
                    isVisible: targetMainWindow.isVisible(),
                    isDevToolsOpened: targetMainWindow.webContents.isDevToolsOpened(),
                    isCrashed: targetMainWindow.webContents.isCrashed(),
                };
            });
        }

        // Polled rather than waiting on ready-to-show: the event can fire before the test subscribes,
        // and under Xvfb the window can still report hidden just after show(), which hung the wait forever.
        await expect.poll(async () => (await getWindowState()).isVisible, { message: "The main window was not visible", timeout: 20_000 }).toBeTruthy();
        const windowState = await getWindowState();

        expect(windowState.isCrashed, "The app has crashed").toBeFalsy();
        expect(windowState.isVisible, "The main window was not visible").toBeTruthy();
        expect(windowState.isDevToolsOpened, "The DevTools panel was open").toBeFalsy();
    });

    test("Main window web content", async () => {
        const element = await mainWindow.$("#app", { strict: true });
        expect(element, "Was unable to find the root element").not.toBeNull();

        const hasPreloadBridge = await mainWindow.evaluate(() => Boolean(window.auth && window.config && window.settings && window.tachyon));
        expect(hasPreloadBridge, "Preload script failed to expose bridge APIs").toBe(true);
    });

    test("Survives a Tachyon disconnect and reconnect", async () => {
        const pageErrors: Error[] = [];
        mainWindow.on("pageerror", (error) => pageErrors.push(error));

        // The stores react to these IPC events rather than to the socket itself, so driving them
        // from main exercises the real handlers without needing a reachable Tachyon server.
        for (const channel of ["tachyon:disconnected", "tachyon:connected", "tachyon:disconnected"]) {
            await electronApp.evaluate(({ BrowserWindow }, name) => {
                BrowserWindow.getAllWindows()[0].webContents.send(name);
            }, channel);
        }

        await mainWindow.waitForTimeout(500);

        expect(pageErrors, `Uncaught errors after disconnect: ${pageErrors.map((e) => e.message).join(", ")}`).toHaveLength(0);
        expect(await mainWindow.$("#app", { strict: true }), "The app was torn down by a disconnect").not.toBeNull();
    });
});
