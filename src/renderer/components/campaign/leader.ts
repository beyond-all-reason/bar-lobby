// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The thin line from the mission's site to the top right corner of a picture block, as the briefing and the debrief
// draw it. Both ends are read from where the layout put the two parts, in the stage's own pixels, so the line follows
// the tokens that place them. The block may come and go while the screen is up: the line is measured each time it
// is there.

import { onBeforeUnmount, reactive, watch, type ComponentPublicInstance, type Ref } from "vue";

export function useLeader(site: Ref<HTMLElement | undefined>, block: Ref<ComponentPublicInstance | undefined>) {
    const line = reactive({ x1: 0, y1: 0, x2: 0, y2: 0 });
    let observer: ResizeObserver | undefined;

    function measure() {
        const from = site.value;
        const to = block.value?.$el as HTMLElement | undefined;
        if (!from || !to) return;
        // The picture under the block's heading, when the block has one.
        const picture = to.querySelector<HTMLElement>(".picture");
        line.x1 = from.offsetLeft;
        line.y1 = from.offsetTop;
        line.x2 = to.offsetLeft + to.offsetWidth;
        line.y2 = to.offsetTop + (picture?.offsetTop ?? 0);
    }

    // After the layout has the parts in place.
    watch(
        [site, block],
        () => {
            observer?.disconnect();
            observer = undefined;
            const to = block.value?.$el as HTMLElement | undefined;
            if (!to) return;
            measure();
            observer = new ResizeObserver(measure);
            observer.observe(to);
        },
        { flush: "post" }
    );
    onBeforeUnmount(() => observer?.disconnect());

    return line;
}
