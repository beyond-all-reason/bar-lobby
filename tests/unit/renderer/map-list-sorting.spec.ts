// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { MapData } from "@main/content/maps/map-data";
import type { MapFilterState } from "@renderer/components/maps/filters/map-filter-state";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref, watch } from "vue";

const { store } = vi.hoisted(() => ({
    store: {
        rows: [] as MapData[],
        canAcquireMap: true,
    },
}));

function makeCollection(rows: MapData[]) {
    let current = rows;
    const self = {
        filter(predicate: (map: MapData) => boolean) {
            current = current.filter(predicate);
            return self;
        },
        limit(count: number) {
            current = current.slice(0, count);
            return self;
        },
        async toArray() {
            return [...current];
        },
        async primaryKeys() {
            return current.map((map) => map.springName);
        },
        async sortBy(key: keyof MapData) {
            return [...current].sort((a, b) => compareValues(a[key], b[key]));
        },
    };

    return self;
}

function compareValues(a: unknown, b: unknown): number {
    if (typeof a === "number" && typeof b === "number") return a - b;
    return String(a).localeCompare(String(b));
}

vi.mock("@renderer/i18n", () => ({
    useTypedI18n: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/logic/edition", () => ({
    editionLogic: {
        canAcquire: () => store.canAcquireMap,
    },
}));

vi.mock("@renderer/store/db", () => ({
    db: {
        maps: {
            filter: (predicate: (map: MapData) => boolean) => makeCollection(store.rows).filter(predicate),
            orderBy: (key: keyof MapData) => {
                const sorted = [...store.rows].sort((a, b) => compareValues(a[key], b[key]));
                return makeCollection(sorted);
            },
        },
    },
}));

vi.mock("@renderer/composables/useDexieLiveQuery", () => ({
    useDexieLiveQueryWithDeps: <T>(deps: unknown, querier: () => Promise<T>) => {
        const result = ref<T | undefined>(undefined);
        watch(
            deps as Parameters<typeof watch>[0],
            async () => {
                result.value = await querier();
            },
            { immediate: true }
        );
        return result;
    },
}));

vi.mock("@vueuse/core", () => ({
    useInfiniteScroll: vi.fn(),
}));

const SelectStub = defineComponent({
    name: "SelectStub",
    props: {
        modelValue: { type: Object, default: undefined },
        options: { type: Array, default: () => [] },
    },
    emits: ["update:modelValue"],
    template: "<div class='select-stub' />",
});

const MapOverviewCardStub = defineComponent({
    name: "MapOverviewCard",
    props: {
        map: { type: Object, required: true },
    },
    template: "<div class='map-card-stub' :data-spring-name='map.springName'>{{ map.displayName }}</div>",
});

import MapListComponent from "@renderer/components/maps/MapListComponent.vue";

function makeMap(springName: string, overrides: Partial<MapData> = {}): MapData {
    return {
        author: "Mapper",
        certified: true,
        displayName: springName,
        filename: `${springName}.sd7`,
        images: { preview: `https://example.test/${springName}.webp` },
        mapHeight: 16,
        mapLists: ["live"],
        mapWidth: 16,
        playerCountMax: 8,
        playerCountMin: 2,
        springName,
        startboxesSet: [],
        tags: ["4v4"],
        terrain: ["flat"],
        windMax: 20,
        windMin: 5,
        isInstalled: true,
        ...overrides,
    };
}

function defaultFilters(overrides: Partial<MapFilterState> = {}): MapFilterState {
    return {
        favoritesOnly: false,
        downloadedOnly: false,
        minPlayers: 2,
        maxPlayers: 16,
        terrain: {},
        gameType: {},
        ...overrides,
    };
}

function mountList(filters = defaultFilters()) {
    return mount(MapListComponent, {
        props: { filters },
        global: {
            stubs: {
                SearchBox: true,
                Select: SelectStub,
                MapOverviewCard: MapOverviewCardStub,
                TransitionGroup: { template: "<div><slot /></div>" },
            },
        },
    });
}

describe("MapListComponent", () => {
    beforeEach(() => {
        store.canAcquireMap = true;
        store.rows = [];
    });

    it("sorts across all maps before applying the 30-item scroll limit when sorting by size", async () => {
        // First 35 maps in primary-key order are large (width 24); the last map is small (width 8).
        store.rows = [...Array.from({ length: 35 }, (_, i) => makeMap(`Alpha ${String(i + 1).padStart(2, "0")}`, { mapWidth: 24 })), makeMap("Zeta Small", { mapWidth: 8 })];

        const wrapper = mountList();
        await flushPromises();

        const select = wrapper.findComponent(SelectStub);
        const options = select.props("options") as { dbKey: string }[];
        const sizeOption = options.find((option) => option.dbKey === "mapWidth");
        expect(sizeOption).toBeDefined();

        select.vm.$emit("update:modelValue", sizeOption);
        await flushPromises();

        const cards = wrapper.findAll(".map-card-stub");
        expect(cards).toHaveLength(30);
        expect(cards[0].attributes("data-spring-name")).toBe("Zeta Small");
    });

    it("sorts by displayName across all maps even when springName order differs", async () => {
        store.rows = [
            ...Array.from({ length: 35 }, (_, i) => makeMap(`map_${String(i + 1).padStart(2, "0")}`, { displayName: `Middle ${String(i + 1).padStart(2, "0")}` })),
            makeMap("zzz_last_key", { displayName: "Aardvark Pass" }),
        ];

        const wrapper = mountList();
        await flushPromises();

        const cards = wrapper.findAll(".map-card-stub");
        expect(cards).toHaveLength(30);
        expect(cards[0].attributes("data-spring-name")).toBe("zzz_last_key");
    });

    it("filters by terrain (all selected) and gameType (any selected) and exposes all matching names", async () => {
        store.rows = [
            makeMap("match_1", { terrain: ["hills", "water", "flat"], tags: ["1v1", "2v2"] }),
            makeMap("missing_terrain", { terrain: ["hills"], tags: ["1v1"] }),
            makeMap("wrong_gametype", { terrain: ["hills", "water"], tags: ["8v8"] }),
            makeMap("match_2", { terrain: ["water", "hills"], tags: ["2v2"] }),
        ];

        const wrapper = mountList(
            defaultFilters({
                terrain: { hills: true, water: true },
                gameType: { "1v1": true, "2v2": true },
            })
        );
        await flushPromises();

        const rendered = wrapper.findAll(".map-card-stub").map((card) => card.attributes("data-spring-name"));
        expect(rendered).toEqual(["match_1", "match_2"]);

        const exposed = wrapper.vm as unknown as { matchingMapNames: () => Promise<string[]> };
        expect(await exposed.matchingMapNames()).toEqual(["match_1", "match_2"]);
    });
});
