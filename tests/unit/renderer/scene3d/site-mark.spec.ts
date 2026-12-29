// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The marks of a world's sites, as far as they can be checked without a GPU: that each site has a mark of its own,
// that only the site on show is marked, and that it is gone on the planet's far side; and how high the ground stands
// under a mark. Whether the rings look right can only be seen on screen.

import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { MARK_LOOK } from "@renderer/scene3d/markLook";
import { highestOnMap, highestOnMesh } from "@renderer/scene3d/stage/planet/ground";
import type { HeightCopy } from "@renderer/scene3d/stage/planet/ground";
import { meshDirection } from "@renderer/scene3d/stage/planet/region";
import { SiteMarks } from "@renderer/scene3d/stage/siteMark";
import type { MarkView } from "@renderer/scene3d/stage/siteMark";
import type { Body } from "@renderer/scene3d/rig";

type MarkMesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

/** A made-up planet: one site facing +z, one a quarter of the way round to the east, one on the far side. */
const body: Body = {
    id: "alpha",
    name: "Alpha",
    kind: "planet",
    group: "g",
    position: [0, 0, 0],
    radius: 2,
    sites: [
        { id: "front", name: "Front", lat: 0, lon: 0 },
        { id: "east", name: "East", lat: 0, lon: 90 },
        { id: "back", name: "Back", lat: 0, lon: 180 },
        { id: "north", name: "North", lat: 30, lon: 20 },
    ],
};

/** The design's own frame, filling the window. */
const view: MarkView = { width: 1920, height: 1080, frameWidth: 1920, frameHeight: 1080 };

/** The planet's group with every site's mark in it, as the stage makes it, and a camera looking at the planet from +z. */
function world(at: THREE.Vector3 = new THREE.Vector3(30, 0, 0)) {
    const marks = new SiteMarks();
    const holder = new THREE.Group();
    holder.position.copy(at);
    const meshes = Object.fromEntries(body.sites!.map((site) => [site.id, holder.add(marks.add(body, site)) && (holder.children.at(-1) as MarkMesh)]));
    const camera = new THREE.PerspectiveCamera(35, view.width / view.height, 0.05, 100000);
    const look = (from: [number, number, number], aspect = view.width / view.height) => {
        camera.position.set(at.x + from[0], at.y + from[1], at.z + from[2]);
        camera.aspect = aspect;
        camera.lookAt(at);
        camera.updateProjectionMatrix();
    };
    look([0, 0, 10]);
    return { marks, holder, meshes, camera, look };
}

describe("the marks of a world's sites", () => {
    it("gives every site a mark of its own, at that site, and draws none until one is on show", () => {
        const { marks, meshes, camera } = world();
        expect(new Set(Object.values(meshes)).size).toBe(4);
        marks.update(camera, view, 0);

        for (const mesh of Object.values(meshes)) expect(mesh.visible).toBe(false);
        expect(marks.seen).toBeNull();
        expect(marks.busy).toBe(false);
        // Each is laid out round its own site: its own z is the way out of the planet there.
        const out = (id: string) => new THREE.Vector3(0, 0, 1).applyQuaternion(meshes[id].quaternion);
        expect(out("front").distanceTo(new THREE.Vector3(0, 0, 1))).toBeLessThan(1e-9);
        expect(out("east").distanceTo(new THREE.Vector3(1, 0, 0))).toBeLessThan(1e-9);
        expect(out("north").distanceTo(new THREE.Vector3(Math.cos(Math.PI / 6) * Math.sin(Math.PI / 9), 0.5, Math.cos(Math.PI / 6) * Math.cos(Math.PI / 9)))).toBeLessThan(1e-9);
        // And north on the ground is the disc's own y, which is where the ring starts to be drawn from.
        expect(new THREE.Vector3(0, 1, 0).applyQuaternion(meshes.front.quaternion).distanceTo(new THREE.Vector3(0, 1, 0))).toBeLessThan(1e-9);
    });

    it("draws no mark while none is on show, and fades the last one out", () => {
        const { marks, meshes, camera } = world();
        marks.show("alpha/front");
        marks.update(camera, view, 0);
        marks.update(camera, view, 1);
        expect(marks.seen).not.toBeNull();

        marks.show(null);
        marks.update(camera, view, MARK_LOOK.fadeOut / 4);
        // What stands by the mark in the interface goes at once; the ring itself fades.
        expect(marks.seen).toBeNull();
        expect(meshes.front.visible).toBe(true);
        marks.update(camera, view, MARK_LOOK.fadeOut);
        expect(meshes.front.visible).toBe(false);
        expect(marks.busy).toBe(false);
    });

    it("draws nothing of a mark on the planet's far side or on its edge, and says nothing of where it is", () => {
        const { marks, meshes, camera, holder } = world();
        for (const hidden of ["back", "east"]) {
            marks.show(`alpha/${hidden}`);
            marks.update(camera, view, 1);
            marks.update(camera, view, 1);
            expect(meshes[hidden].visible, hidden).toBe(false);
            expect(marks.seen, hidden).toBeNull();
        }
        // The planet turned about its axis takes its marks with it: the far side comes round, the near side goes.
        holder.rotation.y = Math.PI;
        marks.show("alpha/back");
        marks.update(camera, view, 1);
        expect(meshes.back.visible).toBe(true);
        expect(marks.seen!.x).toBeCloseTo(0.5, 6);
        marks.show("alpha/front");
        marks.update(camera, view, 1);
        expect(meshes.front.visible).toBe(false);
        expect(marks.seen).toBeNull();
    });
});

describe("how high the ground stands round a place", () => {
    /** A height map a degree to the point, flat but for what a test raises. */
    function flat(): HeightCopy & { raise(lat: number, lon: number, value: number): void } {
        const [width, height] = [360, 180];
        const data = new Uint8ClampedArray(width * height * 4);
        return { data, width, height, raise: (lat, lon, value) => void (data[(Math.floor(90 - lat) * width + Math.floor(lon + 180)) * 4] = value) };
    }
    const DEG = Math.PI / 180;

    it("finds the highest point of the height map within reach of the place, and nothing beyond", () => {
        const map = flat();
        map.raise(10.5, 24.5, 255);
        map.raise(-30.5, 60.5, 102);

        expect(highestOnMap(map, 10.5, 20.5, 6 * DEG)).toBe(1);
        expect(highestOnMap(map, 14.5, 24.5, 6 * DEG)).toBe(1);
        expect(highestOnMap(map, 10.5, 12.5, 6 * DEG)).toBe(0);
        expect(highestOnMap(map, 20.5, 24.5, 6 * DEG)).toBe(0);
        expect(highestOnMap(map, -30.5, 60.5, 0)).toBeCloseTo(0.4, 9);
        // The place's own point always counts.
        expect(highestOnMap(map, 10.5, 24.5, 0)).toBe(1);
    });

    it("looks across the map's seam and all the way round at a pole", () => {
        const map = flat();
        map.raise(0.5, -179.5, 255);
        expect(highestOnMap(map, 0.5, 178.5, 4 * DEG)).toBe(1);
        expect(highestOnMap(map, 0.5, 170.5, 4 * DEG)).toBe(0);

        const polar = flat();
        polar.raise(88.5, -100.5, 255);
        expect(highestOnMap(polar, 88.5, 70.5, 5 * DEG)).toBe(1);
        expect(highestOnMap(polar, 80.5, 70.5, 5 * DEG)).toBe(0);
    });

    /** A region mesh of three vertices: at the place, a degree from it and ten degrees from it. */
    function mesh() {
        const geometry = new THREE.BufferGeometry();
        const directions = [meshDirection(10, 20), meshDirection(11, 20), meshDirection(20, 20)];
        geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(directions.flatMap((d) => d.toArray())), 3));
        geometry.setAttribute("regionHeight", new THREE.BufferAttribute(new Float32Array([0.5, 0.75, 2]), 1));
        geometry.setAttribute("regionRise", new THREE.BufferAttribute(new Float32Array([0.25, 1, 0.5, 1, 1, 1]), 2));
        return geometry;
    }

    it("finds the highest vertex of a region's mesh within reach, as tall as the mesh is drawn", () => {
        const at = meshDirection(10, 20);
        expect(highestOnMesh(mesh(), at, 3 * DEG, 1)).toBeCloseTo(0.75, 6);
        expect(highestOnMesh(mesh(), at, 0.5 * DEG, 1)).toBeCloseTo(0.5, 6);
        expect(highestOnMesh(mesh(), at, 12 * DEG, 1)).toBeCloseTo(2, 6);
        // Drawn three times as tall, each vertex gains twice what it rises by; drawn half as tall, it loses half of that.
        expect(highestOnMesh(mesh(), at, 3 * DEG, 3)).toBeCloseTo(0.75 + 2 * 0.5, 6);
        expect(highestOnMesh(mesh(), at, 3 * DEG, 0.5)).toBeCloseTo(0.5, 6);
        // No ground of the mesh's that near, and nothing from a mesh that carries no heights.
        expect(highestOnMesh(mesh(), meshDirection(-40, 100), 3 * DEG, 1)).toBeNull();
        expect(highestOnMesh(new THREE.BufferGeometry(), at, 3 * DEG, 1)).toBeNull();
    });
});
