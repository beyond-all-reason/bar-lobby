// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The portal in the necklace's mark is set up only once it is laid out: mounted out of the page, as in a view kept
// alive while another is shown, it has no size and no theme yet.

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import UiNecklacePortal from "@renderer/components/ui/UiNecklacePortal.vue";

const pen = {
    createImageData: vi.fn((width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) })),
    putImageData: vi.fn(),
};
let width = 0;
let observed: (() => void) | undefined;
const disconnect = vi.fn();

beforeEach(() => {
    width = 0;
    observed = undefined;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pen as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockImplementation(() => width);
    vi.stubGlobal(
        "ResizeObserver",
        class {
            constructor(callback: () => void) {
                observed = callback;
            }
            observe() {}
            disconnect = disconnect;
        }
    );
    vi.stubGlobal(
        "OffscreenCanvas",
        class {
            getContext() {
                return { fillRect() {}, getImageData: () => ({ data: [10, 20, 30, 255] }) };
            }
        }
    );
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    pen.createImageData.mockClear();
    pen.putImageData.mockClear();
    disconnect.mockClear();
});

describe("the necklace's portal", () => {
    it("draws nothing until it has a size, then sets up and draws once", async () => {
        const portal = mount(UiNecklacePortal, { props: { rush: 1, mark: "mark.png" } });
        await flushPromises();
        const canvas = portal.element as HTMLCanvasElement;

        observed!();
        expect(pen.putImageData).not.toHaveBeenCalled();

        width = 65;
        observed!();
        expect(canvas.width).toBe(130);
        expect(pen.createImageData).toHaveBeenCalledWith(130, 130);
        expect(pen.putImageData).toHaveBeenCalledTimes(1);

        // The same size again changes nothing.
        observed!();
        expect(pen.putImageData).toHaveBeenCalledTimes(1);

        portal.unmount();
        expect(disconnect).toHaveBeenCalled();
    });
});
