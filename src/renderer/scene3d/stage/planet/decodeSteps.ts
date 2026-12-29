// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Turning one image file into what a planet texture is made from. The same steps run in the decoding worker and,
// where a worker cannot be had, on the main thread: see decode.ts. Each file is decoded once. Everything else it is
// asked for (a smaller copy, the strips, the small height map) is made from that one decoded picture.

/** What to make of an image. */
export interface DecodeWant {
    /** No wider than this; a wider image is shrunk to it, keeping its shape. */
    limit: number;
    /**
     * Cut the picture into strips of about this many pixels each, to be sent to the graphics card a few a frame.
     * Left out, it comes back whole, as one strip.
     */
    stripPixels?: number;
    /** Also a small copy to read ground heights from, this wide and high, north at the top. */
    heights?: [width: number, height: number];
    /** Leave the values exactly as the file stores them, with no conversion between colour spaces. */
    raw?: boolean;
}

/** A band of the picture, `y` rows down from its first row. Rows run south to north: the picture is flipped as it decodes. */
export interface Strip {
    bitmap: ImageBitmap;
    y: number;
}

export interface Decoded {
    width: number;
    height: number;
    /** The whole picture as bands from its first row down. Whoever holds these closes each bitmap when done with it. */
    strips: Strip[];
    heights: { data: Uint8ClampedArray; width: number; height: number } | null;
}

// Not premultiplied, here and in every copy made from it: a texture's colour must not be scaled by its alpha.
const PLAIN: ImageBitmapOptions = { premultiplyAlpha: "none" };

export async function decodeImage(blob: Blob, want: DecodeWant): Promise<Decoded> {
    // Every bitmap made here, so that a failure part of the way closes them all: a bitmap not closed holds its
    // memory until the collector happens to find it, and these are up to 128 MB each.
    const made: ImageBitmap[] = [];
    const keep = (bitmap: ImageBitmap) => (made.push(bitmap), bitmap);
    const done = (bitmap: ImageBitmap) => (made.splice(made.indexOf(bitmap), 1), bitmap.close());
    try {
        // A texture's first row is its bottom one, so the picture is flipped as it decodes.
        let picture = keep(await createImageBitmap(blob, { ...PLAIN, imageOrientation: "flipY", ...(want.raw ? { colorSpaceConversion: "none" as const } : {}) }));
        if (picture.width > want.limit) {
            const height = Math.max(1, Math.round((picture.height * want.limit) / picture.width));
            const smaller = keep(await createImageBitmap(picture, { ...PLAIN, resizeWidth: want.limit, resizeHeight: height, resizeQuality: "high" }));
            done(picture);
            picture = smaller;
        }

        let heights: Decoded["heights"] = null;
        if (want.heights) {
            const [width, height] = want.heights;
            // Flipped back, so its first row is the north pole.
            const small = keep(await createImageBitmap(picture, { resizeWidth: width, resizeHeight: height, imageOrientation: "flipY" }));
            const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
            if (context) {
                context.drawImage(small, 0, 0);
                heights = { data: context.getImageData(0, 0, width, height).data, width, height };
            }
            done(small);
        }

        const { width, height } = picture;
        const rows = want.stripPixels ? Math.max(16, Math.floor(want.stripPixels / width)) : height;
        if (rows >= height) return { width, height, strips: [{ bitmap: picture, y: 0 }], heights };
        const strips: Strip[] = [];
        for (let y = 0; y < height; y += rows) strips.push({ bitmap: keep(await createImageBitmap(picture, 0, y, width, Math.min(rows, height - y), PLAIN)), y });
        done(picture);
        return { width, height, strips, heights };
    } catch (error) {
        for (const bitmap of made) bitmap.close();
        throw error;
    }
}

/** Close every bitmap of a decoded picture that was not used. */
export function closeDecoded(decoded: Pick<Decoded, "strips">): void {
    for (const strip of decoded.strips) strip.bitmap.close();
    decoded.strips.length = 0;
}
