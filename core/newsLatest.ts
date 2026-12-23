// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Generated from changelog.yaml by dev/changelog.mts — do not edit.
//
// The newest releases, in the page's own bundle so the /news document says what
// changed without waiting for a fetch. The rest of the list is fetched.

import type { Release } from "./changelog";

export const LATEST_RELEASES: Release[] = [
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
    {
        date: "2026-12-23",
        label: null,
        entries: [
            {
                body: "**A run picked up partway no longer becomes your ghost.** A run you took over partway\nthrough, or played on a thinned reading, could become the ghost your next full run\nraced, and it reached the end long before you could. From now on such a run is still\nkept in Runs, marked as partial, but never raced. If you are already racing one from\nbefore, delete that run from Runs and its ghost goes with it.",
                twip: true,
            },
            {
                body: "**Runs on a piece with an unusual time signature stay in Runs.** On an imported piece\nwith a time signature such as 40/4, a run was reported as saved and then gone the next\ntime you opened the page. New runs now stay. Of the runs that already went missing, at\nmost the latest one on each piece comes back.",
                twip: true,
            },
            {
                body: "**Clearing the grand piano stops a download under way.** If you pressed Fetch all and\nthen cleared the recordings or turned the grand piano off, Klimpi kept downloading the\nrest of the pack and filled the space back up. Clearing or switching off now stops the\ndownload where it is.",
                twip: true,
            },
        ],
    },
];
