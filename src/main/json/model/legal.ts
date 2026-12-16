// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { Type } from "@sinclair/typebox";

// Both are keyed by document id, and hold only the latest of each.
export const legalSchema = Type.Object({
    accepted: Type.Record(
        Type.String(),
        Type.Object({
            version: Type.String(),
            // The language it was shown in.
            locale: Type.String(),
            acceptedAt: Type.String(),
        }),
        { default: {} }
    ),
    postponed: Type.Record(Type.String(), Type.String(), { default: {} }),
});
