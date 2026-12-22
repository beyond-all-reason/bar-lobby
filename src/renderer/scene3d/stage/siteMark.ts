// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The marks of a world's sites: a ring on the ground at a mission's place, with a fainter ring round it. A mark is
// part of its planet. It is a patch of the planet's own ball, at the site's latitude and longitude and just over the
// highest ground under it, and it is drawn with the planet: it turns with it, is foreshortened as the ground is,
// goes behind the planet's edge with the ground, and the hills in front of it hide it. It is drawn after the
// planet's clouds and air, so it reads through them.
//
// Every site has a mark of its own, and nothing moves from one to another. The mark of the site on show draws in:
// its ring is swept round, then the fainter ring opens out from it. The mark of a site no longer on show fades,
// quicker than it came. Which site is on show, and when, is the director's to say (see ../director.ts).
//
// How big it is. The rings are a size on the ground, a share of the planet's radius, so a mark grows as the camera
// comes in on it as the ground does; that is what makes it read as lying there. Only where a shot would make it too
// small to find or large enough to fill the view is it held to a least and a most size on screen. The lines are the
// other way about: so many pixels thick whatever the distance, since a line that scaled with the ground would be a
// hair from far off and a slab close to. They are that thick where the ground faces the camera and thinner where
// it leans away, as paint would be, and never thinner than a pixel or so.
//
// Its colours, sizes and timing are the theme's: see ../markLook.ts.

import * as THREE from "three";
import { siteFrame } from "../rig";
import type { Body, Site } from "../rig";
import { MARK_LOOK } from "../markLook";
import type { MarkColour, MarkLook } from "../markLook";

/** How far over the highest ground under it a mark is drawn, as a share of the body's radius. */
export const MARK_CLEAR = 0.0015;
/** The most a mark is ever grown on the ground to keep its least size on screen, in times its own size. */
export const MARK_GROWN_MOST = 3;
/** The patch of ground a mark's height is found over is this much wider than the mark, and goes up in steps of it, radians. */
export const MARK_REACH_STEP = 0.02;
/** After the planet (0), its clouds (1) and its shells and air (2 and 3). */
export const MARK_ORDER = 4;
/**
 * How squarely the ground at the site faces the camera, 1 seen from straight above and 0 on the planet's edge: the
 * mark is gone under the first and whole from the second, and what belongs to it in the interface is shown from the
 * third.
 */
export const MARK_FACING = { gone: 0.02, whole: 0.14, told: 0.08 };
/** The stage's pixels are those of a frame this high (see the stage's FRAME_ASPECT): the theme's sizes are in them. */
const DESIGN_HEIGHT = 1080;
/** The thinnest a line is drawn, in the screen's own pixels. */
const LINE_LEAST = 1.25;
const RAD = Math.PI / 180;

/** What a mark needs of a planet's ground: see FullPlanet in planet/planet.ts. */
export interface MarkGround {
    groundTop(lat: number, lon: number, reach: number): number;
}

/** The view a frame is drawn in: the canvas, and the design's frame fitted inside it, in the page's pixels. */
export interface MarkView {
    width: number;
    height: number;
    frameWidth: number;
    frameHeight: number;
}

/**
 * Where a mark is on screen: its middle as shares of the frame's width and height (0 to 1 across it, beyond for a
 * window wider or taller than the frame), and how far out its outermost ring is, as a share of the frame's height.
 */
export interface MarkSeen {
    x: number;
    y: number;
    radius: number;
}

// The patch is a flat disc of radius 1 until it is drawn: each point is put on the planet's ball, as far round from
// the site as it is from the disc's middle. What the rings are measured in is the distance over the ground.
const VERTEX = `
uniform float uCap;
uniform float uSpan;
varying vec2 vGround;
void main() {
    float out_ = length(position.xy);
    vec2 way = out_ > 0.0 ? position.xy / out_ : vec2(0.0);
    float angle = out_ * uSpan;
    vGround = way * angle * uCap;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vec3(way * sin(angle), cos(angle)) * uCap, 1.0);
}`;

const FRAGMENT = `
uniform float uRing;
uniform float uHalo;
uniform float uEdge;
uniform float uHaloEdge;
uniform float uDrawn;
uniform float uShown;
uniform vec4 uColour;
uniform vec4 uHaloColour;
uniform vec4 uFill;
varying vec2 vGround;

float eased(float t) {
    t = clamp(t, 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}

// How much of this pixel a line covers: \`off\` from its middle, \`half_\` its half-thickness, \`pixel\` a pixel's
// width, all on the ground. Never thinner than the least a line is drawn.
float line(float off, float half_, float pixel) {
    float reach = max(half_, ${(LINE_LEAST / 2).toFixed(3)} * pixel);
    return 1.0 - smoothstep(reach - 0.5 * pixel, reach + 0.5 * pixel, abs(off));
}

void main() {
    float away = length(vGround);
    float pixel = max(fwidth(away), 1e-9);
    // Drawing in: the ring is swept round from the north by the east, the ground inside it darkens with it, and
    // the fainter ring then opens out from the ring to where it stays.
    float round_ = fract(atan(vGround.x, vGround.y) / 6.2831853);
    float swept = clamp((eased(uDrawn / 0.75) * 1.05 - round_) / 0.05, 0.0, 1.0);
    float opened = eased((uDrawn - 0.4) / 0.6);
    float ring = line(away - uRing, uEdge, pixel) * swept * uColour.a;
    float halo = uHalo > 0.0 ? line(away - mix(uRing, uHalo, opened), uHaloEdge, pixel) * opened * uHaloColour.a : 0.0;
    float fill = (1.0 - smoothstep(uRing - pixel, uRing, away)) * eased(uDrawn / 0.75) * uFill.a;
    // One over the other: the fill, the fainter ring, the ring.
    vec4 laid = vec4(uFill.rgb * fill, fill);
    laid = vec4(uHaloColour.rgb * halo, halo) + laid * (1.0 - halo);
    laid = vec4(uColour.rgb * ring, ring) + laid * (1.0 - ring);
    float alpha = laid.a * uShown;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(laid.rgb / laid.a, alpha);
    #include <colorspace_fragment>
}`;

interface Mark {
    key: string;
    body: Body;
    site: Site;
    mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    /** How far its drawing in has come, 0 to 1. */
    drawn: number;
    /** How much of it is left as it fades, 1 to 0. */
    strength: number;
}

function uniformsOf() {
    return {
        uCap: { value: 1 },
        uSpan: { value: 0.1 },
        uRing: { value: 0 },
        uHalo: { value: 0 },
        uEdge: { value: 0 },
        uHaloEdge: { value: 0 },
        uDrawn: { value: 0 },
        uShown: { value: 0 },
        uColour: { value: new THREE.Vector4() },
        uHaloColour: { value: new THREE.Vector4() },
        uFill: { value: new THREE.Vector4() },
    };
}

const colour = new THREE.Color();
/** A colour of the screen's as the shader takes it: its light, and how opaque it is. */
function setColour(to: THREE.Vector4, [r, g, b, a]: MarkColour): void {
    colour.setRGB(r, g, b, THREE.SRGBColorSpace);
    to.set(colour.r, colour.g, colour.b, a);
}

export class SiteMarks {
    private marks = new Map<string, Mark>();
    /** The marks being drawn: the one on show, and any still fading. */
    private live = new Set<Mark>();
    /** The ground of the bodies that have a full planet, by body id. A body without has its plain ball. */
    private grounds = new Map<string, MarkGround>();
    private onShow: string | null = null;
    private look: MarkLook = MARK_LOOK;
    private patch: THREE.BufferGeometry | null = null;
    private lastUpdate = 0;
    private told: MarkSeen | null = null;
    private out = new THREE.Vector3();
    private point = new THREE.Vector3();
    private eye = new THREE.Vector3();
    private ahead = new THREE.Vector3();
    private basis = new THREE.Matrix4();

    /** The mark of a site, for its body's group: centred on the body, turning with it. Not drawn until it is on show. */
    add(body: Body, site: Site): THREE.Object3D {
        // A disc fine enough to lie on the ball and to carry a ring round without corners.
        this.patch ??= new THREE.RingGeometry(0, 1, 96, 12);
        const material = new THREE.ShaderMaterial({
            uniforms: uniformsOf(),
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
            side: THREE.DoubleSide,
            transparent: true,
            depthWrite: false,
        });
        const mesh = new THREE.Mesh(this.patch, material);
        // The disc's own z is the way out of the planet through the site, its y north and its x east.
        const frame = siteFrame(site);
        mesh.quaternion.setFromRotationMatrix(this.basis.makeBasis(new THREE.Vector3(...frame.x), new THREE.Vector3(...frame.y), new THREE.Vector3(...frame.z)));
        mesh.visible = false;
        // Its points are placed as it is drawn, so its own bounds say nothing of where it is.
        mesh.frustumCulled = false;
        mesh.renderOrder = MARK_ORDER;
        const key = `${body.id}/${site.id}`;
        this.marks.set(key, { key, body, site, mesh, drawn: 0, strength: 0 });
        return mesh;
    }

    /** Forget every mark, as when the world is made again. The site on show stays the one to mark. */
    clear(): void {
        this.marks.clear();
        this.live.clear();
        this.grounds.clear();
        this.told = null;
    }

    /** The ground a body's marks lie on: its full planet's, or none for its plain ball. */
    ground(bodyId: string, ground: MarkGround | null): void {
        if (ground) this.grounds.set(bodyId, ground);
        else this.grounds.delete(bodyId);
    }

    /** Mark one site, by "body/site", or none. The one marked before fades. */
    show(site: string | null): void {
        this.onShow = site;
    }

    /** The site marked, by "body/site". */
    get shown(): string | null {
        return this.onShow;
    }

    /** Take up a look: the marks are drawn with it from the next frame. */
    wear(look: MarkLook): void {
        this.look = look;
    }

    /** Whether a mark is drawing in or fading: the scene draws at full rate until it is done. */
    get busy(): boolean {
        for (const mark of this.live) if (mark.key !== this.onShow || mark.drawn < 1 || mark.strength < 1) return true;
        return false;
    }

    /** Where the mark on show was on screen in the last frame; null when there is none, or none to be seen. */
    get seen(): MarkSeen | null {
        return this.told;
    }

    /** How a site's mark stands now, for looking at: null if it is not being drawn. */
    state(site: string): { drawn: number; strength: number; visible: boolean; radius: number; ring: number; halo: number } | null {
        const mark = this.marks.get(site);
        if (!mark || !this.live.has(mark)) return null;
        const uniforms = mark.mesh.material.uniforms;
        return { drawn: mark.drawn, strength: mark.strength, visible: mark.mesh.visible, radius: uniforms.uCap.value, ring: uniforms.uRing.value, halo: uniforms.uHalo.value };
    }

    /**
     * Once a frame, before drawing, with the camera where the frame has it: move the marks' drawing in and fading on
     * by `seconds` (the time since the last call, when not given) and size and place them for the camera.
     */
    update(camera: THREE.PerspectiveCamera, view: MarkView, seconds?: number): void {
        const now = performance.now();
        const passed = seconds ?? (this.lastUpdate ? Math.min(0.1, (now - this.lastUpdate) / 1000) : 0);
        this.lastUpdate = now;
        const marked = this.onShow ? this.marks.get(this.onShow) : undefined;
        if (marked && !this.live.has(marked)) {
            marked.drawn = 0;
            marked.strength = 1;
            this.live.add(marked);
        }
        this.told = null;
        if (this.live.size === 0) return;
        const { drawIn, fadeOut } = this.look;
        camera.updateMatrixWorld();
        for (const mark of this.live) {
            // A planet still being read in is not drawn, nor is anything on it. Its mark waits for it: it draws in
            // when there is a planet to draw it on, and until then there is nothing to stand anything by.
            if (mark === marked && mark.mesh.parent?.visible === false) continue;
            if (mark === marked) {
                mark.drawn = drawIn > 0 ? Math.min(1, mark.drawn + passed / drawIn) : 1;
                // One called back while it fades comes back as fast as it was going.
                mark.strength = fadeOut > 0 ? Math.min(1, mark.strength + passed / fadeOut) : 1;
            } else {
                mark.strength = fadeOut > 0 ? mark.strength - passed / fadeOut : 0;
                if (mark.strength <= 0) {
                    mark.strength = mark.drawn = 0;
                    mark.mesh.visible = false;
                    this.live.delete(mark);
                    continue;
                }
            }
            const seen = this.place(mark, camera, view);
            if (mark === marked) this.told = seen;
        }
    }

    /** Size and place one mark for the camera, and say where it is on screen if it can be seen there. */
    private place(mark: Mark, camera: THREE.PerspectiveCamera, view: MarkView): MarkSeen | null {
        const look = this.look;
        const { body, site, mesh } = mark;
        const uniforms = mesh.material.uniforms;
        mesh.updateWorldMatrix(true, false);
        const out = this.out.setFromMatrixColumn(mesh.matrixWorld, 2).normalize();
        const point = this.point.setFromMatrixPosition(mesh.matrixWorld).addScaledVector(out, body.radius);
        const eye = this.eye.setFromMatrixPosition(camera.matrixWorld);
        const ahead = camera.getWorldDirection(this.ahead);

        // What one of the stage's pixels is on the ground at the site, where the ground faces the camera.
        const depth = Math.max(1e-6, point.clone().sub(eye).dot(ahead));
        const pixel = ((2 * depth * Math.tan((camera.fov * RAD) / 2)) / Math.max(1, view.height)) * (view.frameHeight / DESIGN_HEIGHT);
        // The ring is its size on the ground, unless that would be under the least or over the most on screen.
        const own = (look.size / 2) * body.radius;
        const ring = Math.min(own * MARK_GROWN_MOST, Math.max((look.sizeMin / 2) * pixel, Math.min((look.sizeMax / 2) * pixel, own)));
        const halo = look.haloSize > look.size ? ring * (look.haloSize / look.size) : 0;
        const edge = (look.edgeWidth / 2) * pixel;
        const haloEdge = (look.haloWidth / 2) * pixel;
        const outer = Math.max(ring, halo);

        // Over the highest ground under it, found over a patch that only changes when the mark's size on the ground does.
        const reach = (Math.ceil(outer / body.radius / MARK_REACH_STEP) + 1) * MARK_REACH_STEP;
        const top = this.grounds.get(body.id)?.groundTop(site.lat, site.lon, reach) ?? body.radius;
        const cap = top + MARK_CLEAR * body.radius;
        point.addScaledVector(out, cap - body.radius);

        // Gone as the ground at the site turns edge-on, before the planet's edge would cut it in two.
        const facing = out.dot(eye.sub(point).normalize());
        const shown = mark.strength * THREE.MathUtils.smoothstep(facing, MARK_FACING.gone, MARK_FACING.whole);
        mesh.visible = shown > 0;
        if (!mesh.visible) return null;

        uniforms.uCap.value = cap;
        // Room past the outermost line for its soft edge.
        uniforms.uSpan.value = (outer + Math.max(edge, haloEdge) + 3 * pixel) / cap;
        uniforms.uRing.value = ring;
        uniforms.uHalo.value = halo;
        uniforms.uEdge.value = edge;
        uniforms.uHaloEdge.value = haloEdge;
        uniforms.uDrawn.value = mark.drawn;
        uniforms.uShown.value = shown;
        setColour(uniforms.uColour.value, look.edge);
        setColour(uniforms.uHaloColour.value, look.halo);
        setColour(uniforms.uFill.value, look.fill);

        if (facing < MARK_FACING.told) return null;
        const on = point.project(camera);
        if (!(Math.abs(on.x) <= 1 && Math.abs(on.y) <= 1 && on.z > -1 && on.z < 1)) return null;
        return {
            x: ((on.x * 0.5 + 0.5) * view.width - (view.width - view.frameWidth) / 2) / view.frameWidth,
            y: ((0.5 - on.y * 0.5) * view.height - (view.height - view.frameHeight) / 2) / view.frameHeight,
            radius: outer / pixel / DESIGN_HEIGHT,
        };
    }
}
