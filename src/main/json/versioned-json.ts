// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "node:fs/promises";
import type { TSchema } from "@sinclair/typebox";
import Ajv2020, { type ValidateFunction } from "ajv/dist/2020";

const ajv = new Ajv2020({ strict: true, allErrors: true });

export const compileVersioned = <T>(schema: TSchema): ValidateFunction<T> => ajv.compile<T>(schema);

export type VersionedRead<T> = { value: T } | { missing: true } | { problem: string };

/**
 * Reads a JSON file with a `formatVersion`, as it is written. One from a newer client, or one that can't be read
 * or doesn't validate (perhaps only half synced), comes back as a problem, for the caller to leave alone.
 */
export async function readVersionedJson<T>(filePath: string, validate: ValidateFunction<T>, supportedVersion: number): Promise<VersionedRead<T>> {
    let text: string;
    try {
        text = await fs.readFile(filePath, "utf8");
    } catch (err) {
        return (err as NodeJS.ErrnoException).code === "ENOENT" ? { missing: true } : { problem: `Cannot be read: ${err instanceof Error ? err.message : String(err)}` };
    }

    let value: unknown;
    try {
        value = JSON.parse(text);
    } catch (err) {
        return { problem: `Not valid JSON: ${err instanceof Error ? err.message : String(err)}` };
    }

    const formatVersion = (value as { formatVersion?: unknown } | null)?.formatVersion;
    if (typeof formatVersion === "number" && formatVersion > supportedVersion) {
        return { problem: `Written by a newer client: format version ${formatVersion}, and this client supports up to ${supportedVersion}` };
    }
    if (!validate(value)) {
        return { problem: ajv.errorsText(validate.errors) };
    }

    return { value };
}
