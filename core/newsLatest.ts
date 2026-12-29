// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Generated from changelog.yaml by dev/changelog.mts — do not edit.
//
// The newest releases, in the page's own bundle so the /news document says what
// changed without waiting for a fetch. The rest of the list is fetched.

import type { Release } from "./changelog";

export const LATEST_RELEASES: Release[] = [
    {
        date: "2026-12-29",
        label: null,
        entries: [
            {
                body: '**"Last played" counts days the way you do.** On the Stats page, a piece you played\nlate last night said "Played today" the next morning, and one from the night before\nlast said one day ago. The repertoire list now counts calendar days, so last night is\nyesterday.',
                twip: true,
            },
        ],
    },
    {
        date: "2026-12-24",
        label: null,
        entries: [
            {
                body: "**Restoring a score backup keeps the composer you typed.** When you imported a score\nand filled in or changed its composer, a backup remembered your name but restoring it\nput back whatever the file itself said, or nothing at all. The composer you typed now\ncomes back with the score, and so does a composer you cleared.",
                twip: true,
            },
        ],
    },
];
