// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { Type } from "@sinclair/typebox";

export const accountSchema = Type.Object({
    token: Type.String({ default: "" }),
    refreshToken: Type.String({ default: "" }),
    // Access tokens are opaque to us, so their lifetime has to be recorded here
    // rather than read back out of the token.
    expiresAt: Type.Number({ default: 0 }),
    // Deliberately has no default: absent means the file predates this field and
    // we have to work out for ourselves whether the values are encrypted.
    encrypted: Type.Optional(Type.Boolean()),
    // The server that issued the stored tokens. The active server can change
    // between runs without the user touching it, when config brings a new
    // default, and the tokens must not be offered to a server that didn't issue
    // them. Absent means the file predates this field and the issuer is unknown.
    server: Type.Optional(Type.String()),
    // Who the stored credentials belong to. Kept beside them so the two can't
    // drift apart, and so the name is available before any socket exists. Only
    // the server can tell us this, so it lands here when user/self arrives.
    identity: Type.Optional(
        Type.Object({
            userId: Type.String(),
            username: Type.String(),
            displayName: Type.String(),
            countryCode: Type.String({ default: "" }),
        })
    ),
    // A Steam profile's account has been linked to a BAR account. Its identity is then kept here like a
    // browser sign-in's, since it no longer changes with every Steam session.
    linked: Type.Optional(Type.Boolean()),
    // The one-time offer to link the browser sign-in has been answered, either way.
    linkPromptShown: Type.Optional(Type.Boolean()),
});
