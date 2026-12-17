// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Generated from changelog.yaml by dev/changelog.mts — do not edit.
//
// The newest releases, in the page's own bundle so the /news document says what
// changed without waiting for a fetch. The rest of the list is fetched.

import type { Release } from "./changelog";

export const LATEST_RELEASES: Release[] = [
    {
        date: "2026-12-17",
        label: null,
        entries: [
            {
                body: "**A piece we fix reaches you too.** When a score had a note below the keyboard, we\ncorrected it, but a device that had opened the piece before kept the broken copy for\ngood. A piece now checks for a newer copy each time you open it, and one you have\nopened still opens with no connection. Klimpi's offline copy also stops growing with\nevery update: it keeps what the current version uses and lets the rest go.",
                twip: true,
            },
        ],
    },
    {
        date: "2026-11-17",
        label: null,
        entries: [
            {
                body: "**A rhythm round always has something to clap.** At the levels where rests sit beside\nthe beats, a round could come up as nothing but rests — a line to read with no tap in\nit, where any tap you gave counted as a spare one. Every round now asks for at least\none.",
                twip: true,
            },
        ],
    },
];
