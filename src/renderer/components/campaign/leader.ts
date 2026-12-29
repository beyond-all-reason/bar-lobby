// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The thin line from the mission's site to the top right corner of a picture block, as the briefing and the debrief
// draw it. The site's end is the mark the scene draws on the planet: the scene says where that is on screen, and the
// line runs to the mark's rim and follows it as the camera moves. With no mark to be seen there is no line. The
// block's end is read from where the layout put the block, in the stage's own pixels, so the line follows the tokens
// that place it. The block may come and go while the screen is up: it is measured each time it is there.

import { computed, onBeforeUnmount, reactive, watch, type ComponentPublicInstance, type ComputedRef, type Ref } from "vue";

/** Where the scene has the site's mark: see SceneMark in @renderer/logic/scene-driver. */
type Mark = { x: number; y: number; radius: number } | null;

export interface LeaderLine {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

export function useLeader(mark: () => Mark, block: Ref<ComponentPublicInstance | undefined>): ComputedRef<LeaderLine | null> {
    // The block's corner, and the size of the stage it is laid out in.
    const measured = reactive({ there: false, x: 0, y: 0, width: 0, height: 0 });
    let observer: ResizeObserver | undefined;

    function measure() {
        const to = block.value?.$el as HTMLElement | undefined;
        const stage = (to?.offsetParent ?? to?.parentElement) as HTMLElement | null | undefined;
        measured.there = !!to && !!stage;
        if (!to || !stage) return;
        // The picture under the block's heading, when the block has one.
        const picture = to.querySelector<HTMLElement>(".picture");
        measured.x = to.offsetLeft + to.offsetWidth;
        measured.y = to.offsetTop + (picture?.offsetTop ?? 0);
        measured.width = stage.offsetWidth;
        measured.height = stage.offsetHeight;
    }

    // After the layout has the parts in place.
    watch(
        block,
        () => {
            observer?.disconnect();
            observer = undefined;
            measure();
            const to = block.value?.$el as HTMLElement | undefined;
            if (!to) return;
            observer = new ResizeObserver(measure);
            observer.observe(to);
        },
        { flush: "post", immediate: true }
    );
    onBeforeUnmount(() => observer?.disconnect());

    return computed(() => {
        const at = mark();
        if (!at) return null;
        const [x, y] = [at.x * measured.width, at.y * measured.height];
        // Until the block has been measured, which is before anything is painted, the line has no length.
        if (!measured.there) return { x1: x, y1: y, x2: x, y2: y };
        const [dx, dy] = [measured.x - x, measured.y - y];
        const length = Math.hypot(dx, dy);
        // From the mark's rim, not across it. A block whose corner is on the mark has no line to draw.
        const rim = at.radius * measured.height;
        if (length > 0 && length <= rim) return null;
        const start = length > 0 ? rim / length : 0;
        return { x1: x + dx * start, y1: y + dy * start, x2: measured.x, y2: measured.y };
    });
}
