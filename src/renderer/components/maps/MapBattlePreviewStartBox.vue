<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: MIT
-->

<template>
    <div
        ref="boxElement"
        class="box-container box highlight"
        :style="boxStyles"
        :class="{ dragging: isDragging, resizing: isResizing, disabled: props.disabled }"
    >
        <div class="box-tooltip" @mousedown="startDrag">
            <div class="box-tooltip-side n-side" @mousedown.stop="startResize('n', null, $event)"></div>
            <div class="box-tooltip-side e-side" @mousedown.stop="startResize(null, 'e', $event)"></div>
            <div class="box-tooltip-side s-side" @mousedown.stop="startResize('s', null, $event)"></div>
            <div class="box-tooltip-side w-side" @mousedown.stop="startResize(null, 'w', $event)"></div>
            <div class="box-tooltip-corner ne-corner" @mousedown.stop="startResize('n', 'e', $event)"></div>
            <div class="box-tooltip-corner se-corner" @mousedown.stop="startResize('s', 'e', $event)"></div>
            <div class="box-tooltip-corner nw-corner" @mousedown.stop="startResize('n', 'w', $event)"></div>
            <div class="box-tooltip-corner sw-corner" @mousedown.stop="startResize('s', 'w', $event)"></div>
            <span>{{ id + 1 }}</span>
        </div>
    </div>
</template>

<script setup lang="ts">
import { ref, computed } from "vue";
import { StartBox } from "tachyon-protocol/types";

const props = defineProps({
    id: {
        type: Number,
        required: true,
    },
    box: {
        type: Object as () => StartBox,
        required: true,
    },
    disabled: {
        type: Boolean,
        required: false,
        default: false,
    },
});

const emit = defineEmits<{
    (event: "update:box", box: StartBox): void;
}>();

// Reference to the box element
const boxElement = ref<HTMLElement | null>(null);

// Track drag state
const isDragging = ref(false);
const isResizing = ref(false);
const activeHandle = ref<{ h: string | null; v: string | null }>({ h: null, v: null });
const startPos = ref({ x: 0, y: 0 });
const startBox = ref<StartBox | null>(null);
const parentRect = ref<DOMRect | null>(null);

// Computed styles to directly manipulate the DOM during drag/resize
const boxStyles = computed(() => {
    return {
        top: `${props.box.top * 100}%`,
        left: `${props.box.left * 100}%`,
        width: `${(props.box.right - props.box.left) * 100}%`,
        height: `${(props.box.bottom - props.box.top) * 100}%`,
    };
});

// Main box drag handler
function startDrag(event: MouseEvent) {
    if (props.disabled) return;
    // Ignore if clicked on resize handles
    if (
        (event.target as HTMLElement).classList.contains("box-tooltip-side") ||
        (event.target as HTMLElement).classList.contains("box-tooltip-corner")
    ) {
        return;
    }

    event.preventDefault();
    isDragging.value = true;

    // Store initial positions
    startPos.value = { x: event.clientX, y: event.clientY };
    startBox.value = { ...props.box };

    // Get the parent container dimensions for coordinate calculations
    const mapElement = boxElement.value?.closest(".map");
    if (mapElement) {
        parentRect.value = mapElement.getBoundingClientRect();
    }

    // Add event listeners for move and up
    document.addEventListener("mousemove", handleDrag);
    document.addEventListener("mouseup", endDrag);

    // Add visual feedback
    if (boxElement.value) {
        boxElement.value.classList.add("dragging");
    }
}

function handleDrag(event: MouseEvent) {
    if (props.disabled) return;
    if (!isDragging.value || !startBox.value || !parentRect.value || !boxElement.value) return;

    // Calculate the drag delta in normalized coordinates (0-1)
    const dx = (event.clientX - startPos.value.x) / parentRect.value.width;
    const dy = (event.clientY - startPos.value.y) / parentRect.value.height;

    // Calculate box dimensions
    const width = startBox.value.right - startBox.value.left;
    const height = startBox.value.bottom - startBox.value.top;

    // Calculate new positions, ensuring the box stays within bounds (0-1)
    let newLeft = Math.max(0, Math.min(1 - width, startBox.value.left + dx));
    let newTop = Math.max(0, Math.min(1 - height, startBox.value.top + dy));

    // Apply changes directly to the DOM for smooth dragging
    boxElement.value.style.left = `${newLeft * 100}%`;
    boxElement.value.style.top = `${newTop * 100}%`;
}

function endDrag() {
    if (props.disabled) return;
    if (!isDragging.value || !startBox.value || !parentRect.value || !boxElement.value) {
        resetDrag();
        return;
    }

    // Get the final position from the element's style
    const left = parseFloat(boxElement.value.style.left) / 100;
    const top = parseFloat(boxElement.value.style.top) / 100;

    // Create a new box with updated position but same size
    const newBox = {
        left,
        top,
        right: left + (startBox.value.right - startBox.value.left),
        bottom: top + (startBox.value.bottom - startBox.value.top),
    };

    // Clear inline styles
    boxElement.value.style.left = "";
    boxElement.value.style.top = "";
    boxElement.value.classList.remove("dragging");

    // Emit the update
    emit("update:box", { ...newBox });

    resetDrag();
}

function resetDrag() {
    isDragging.value = false;
    startBox.value = null;
    document.removeEventListener("mousemove", handleDrag);
    document.removeEventListener("mouseup", endDrag);
}

// Resize handlers
function startResize(vertical: "n" | "s" | null, horizontal: "e" | "w" | null, event: MouseEvent) {
    if (props.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    isResizing.value = true;

    if (vertical) activeHandle.value.v = vertical;
    if (horizontal) activeHandle.value.h = horizontal;

    // Store initial positions
    startPos.value = { x: event.clientX, y: event.clientY };
    startBox.value = { ...props.box };

    // Get the parent container dimensions
    const mapElement = boxElement.value?.closest(".map");
    if (mapElement) {
        parentRect.value = mapElement.getBoundingClientRect();
    }

    // Add event listeners for move and up
    document.addEventListener("mousemove", handleResize);
    document.addEventListener("mouseup", endResize);

    // Add visual feedback
    if (boxElement.value) {
        boxElement.value.classList.add("resizing");
    }

    const comb = (vertical ?? "") + (horizontal ?? "");

    // Set cursor for the entire document during resize
    switch (comb) {
        case "n":
        case "s":
            document.body.style.cursor = "ns-resize";
            break;
        case "e":
        case "w":
            document.body.style.cursor = "ew-resize";
            break;
        case "ne":
        case "sw":
            document.body.style.cursor = "nesw-resize";
            break;
        case "nw":
        case "se":
            document.body.style.cursor = "nwse-resize";
            break;
    }
}

function handleResize(event: MouseEvent) {
    if (props.disabled) return;
    if (!isResizing.value || !startBox.value || !parentRect.value || !activeHandle.value || !boxElement.value) return;

    // Calculate the movement in normalized coordinates (0-1)
    const dx = (event.clientX - startPos.value.x) / parentRect.value.width;
    const dy = (event.clientY - startPos.value.y) / parentRect.value.height;

    // Start with the initial size
    const newBox = { ...startBox.value };

    // Update the appropriate sides based on which handle is dragged

    // Vertical Sides
    switch (activeHandle.value.v) {
        case "n":
            newBox.top = Math.min(newBox.bottom - 0.05, startBox.value.top + dy);
            break;
        case "s":
            newBox.bottom = Math.max(newBox.top + 0.05, startBox.value.bottom + dy);
            break;
    }

    // Horizontal Sides
    switch (activeHandle.value.h) {
        case "e":
            newBox.right = Math.max(newBox.left + 0.05, startBox.value.right + dx);
            break;
        case "w":
            newBox.left = Math.min(newBox.right - 0.05, startBox.value.left + dx);
            break;
    }

    // Clamp values to ensure they stay within bounds
    newBox.top = Math.max(0, Math.min(1, newBox.top));
    newBox.right = Math.max(0, Math.min(1, newBox.right));
    newBox.bottom = Math.max(0, Math.min(1, newBox.bottom));
    newBox.left = Math.max(0, Math.min(1, newBox.left));

    // Apply changes directly to DOM
    boxElement.value.style.top = `${newBox.top * 100}%`;
    boxElement.value.style.left = `${newBox.left * 100}%`;
    boxElement.value.style.width = `${(newBox.right - newBox.left) * 100}%`;
    boxElement.value.style.height = `${(newBox.bottom - newBox.top) * 100}%`;
}

function endResize() {
    if (props.disabled) return;
    if (!isResizing.value || !boxElement.value) {
        resetResize();
        return;
    }

    // Get the final dimensions from the element's style
    const top = parseFloat(boxElement.value.style.top) / 100;
    const left = parseFloat(boxElement.value.style.left) / 100;
    const width = parseFloat(boxElement.value.style.width) / 100;
    const height = parseFloat(boxElement.value.style.height) / 100;

    // Create the new box
    const newBox = {
        top,
        left,
        right: left + width,
        bottom: top + height,
    };

    // Clear inline styles
    boxElement.value.style.top = "";
    boxElement.value.style.left = "";
    boxElement.value.style.width = "";
    boxElement.value.style.height = "";
    boxElement.value.classList.remove("resizing");

    // Update the store
    emit("update:box", { ...newBox });

    resetResize();
}

function resetResize() {
    isResizing.value = false;
    activeHandle.value = { v: null, h: null };
    startBox.value = null;
    document.body.style.cursor = "";
    document.removeEventListener("mousemove", handleResize);
    document.removeEventListener("mouseup", endResize);
}
</script>

<style lang="scss" scoped>
// The box and its handles are tints of the outline colour over the map. Each tint is mixed with transparent here because
// a theme may make the surface tokens opaque, and the map has to show through whatever a theme sets.
.box {
    position: absolute;
    box-sizing: border-box;
    transition: all 0.1s ease;
    // Nothing here may make the box a stacking context while it is at rest (no transform, opacity or z-index):
    // its handles are stacked against the other boxes, see below.
    will-change: width, height, top, left;
    border: 2px dashed var(--text-primary);

    &.dragging,
    &.resizing {
        transition: none; /* Disable transitions during drag/resize for smoother updates */
        z-index: 10; /* Ensure the box being manipulated appears on top */
    }

    &.dragging,
    &.resizing {
        box-shadow:
            0 0 8px var(--highlight-3),
            0 0 15px var(--highlight-3);
        background-color: color-mix(in srgb, var(--text-primary) 20%, transparent);
    }
}

.box-tooltip {
    height: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
    color: var(--text-primary);
    font-size: var(--font-size-24);
    position: relative;

    cursor:
        url("/src/renderer/assets/images/uimove_0.png") 16 16,
        move !important;
}

// Boxes may overlap, and a later box is drawn over an earlier one. The handles of every box stand above the body of
// every box, so an edge or corner that lies inside another box is still what the pointer meets there.
.box-tooltip-side,
.box-tooltip-corner {
    border-radius: var(--radius-round);
    position: absolute;
    z-index: 1;
}

.box-tooltip-side:hover,
.box-tooltip-corner:hover {
    box-shadow:
        0 0 8px var(--highlight-3),
        0 0 15px var(--highlight-2);
    background-color: color-mix(in srgb, var(--text-primary) 20%, transparent);
}

.box-tooltip-side:active,
.box-tooltip-corner:active {
    box-shadow:
        0 0 8px var(--highlight-3),
        0 0 15px var(--highlight-3);
    background-color: color-mix(in srgb, var(--text-primary) 50%, transparent);
}

.box.disabled .box-tooltip-side:hover,
.box.disabled .box-tooltip-corner:hover,
.box.disabled .box-tooltip-side:active,
.box.disabled .box-tooltip-corner:active {
    box-shadow: none;
    background-color: transparent;
}

$centerOffset: -5px;
$sideWidth: 10px;
$sideLength: calc(100% - $sideWidth);

.box-tooltip-side.n-side {
    width: $sideLength;
    height: $sideWidth;
    top: $centerOffset;
    cursor:
        url("/src/renderer/assets/images/uiresizev_0.png") 16 16,
        ns-resize !important;
}

.box-tooltip-side.e-side {
    width: $sideWidth;
    height: $sideLength;
    right: $centerOffset;
    cursor:
        url("/src/renderer/assets/images/uiresizeh_0.png") 16 16,
        ew-resize !important;
}

.box-tooltip-side.s-side {
    width: $sideLength;
    height: $sideWidth;
    bottom: $centerOffset;
    cursor:
        url("/src/renderer/assets/images/uiresizev_0.png") 16 16,
        ns-resize !important;
}

.box-tooltip-side.w-side {
    width: $sideWidth;
    height: $sideLength;
    left: $centerOffset;
    cursor:
        url("/src/renderer/assets/images/uiresizeh_0.png") 16 16,
        ew-resize !important;
}

.box-tooltip-corner.ne-corner {
    width: $sideWidth;
    height: $sideWidth;
    top: $centerOffset;
    right: $centerOffset;
    cursor:
        url("/src/renderer/assets/images/uiresized2_0.png") 16 16,
        nesw-resize !important;
}

.box-tooltip-corner.se-corner {
    width: $sideWidth;
    height: $sideWidth;
    bottom: $centerOffset;
    right: $centerOffset;
    cursor:
        url("/src/renderer/assets/images/uiresized1_0.png") 16 16,
        nwse-resize !important;
}

.box-tooltip-corner.nw-corner {
    width: $sideWidth;
    height: $sideWidth;
    top: $centerOffset;
    left: $centerOffset;
    cursor:
        url("/src/renderer/assets/images/uiresized1_0.png") 16 16,
        nwse-resize !important;
}

.box-tooltip-corner.sw-corner {
    width: $sideWidth;
    height: $sideWidth;
    bottom: $centerOffset;
    left: $centerOffset;
    cursor:
        url("/src/renderer/assets/images/uiresized2_0.png") 16 16,
        nesw-resize !important;
}

.box.disabled,
.box.disabled .box-tooltip,
.box.disabled .box-tooltip-side,
.box.disabled .box-tooltip-corner {
    cursor: url("/src/renderer/assets/images/cursor_default.png"), auto !important;
}

@keyframes subtleGlow {
    0%,
    100% {
        box-shadow:
            0 0 8px var(--highlight-3),
            0 0 15px var(--highlight-2);
        background-color: var(--surface-1);
    }
    50% {
        box-shadow:
            0 0 15px var(--highlight-3),
            0 0 25px var(--highlight-3);
        background-color: var(--surface-2);
    }
}

.highlight {
    border: 2px dashed var(--text-primary);
    box-shadow:
        0 0 15px var(--highlight-3),
        0 0 25px var(--highlight-3);
    background-color: color-mix(in srgb, var(--text-primary) 10%, transparent);
    // animation: subtleGlow 1.5s infinite ease-in-out; // super resource intensive unfortunately
    transition: all 0.2s ease;
    will-change: width, height, top, left;
}
</style>
