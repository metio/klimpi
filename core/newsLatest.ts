// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Generated from changelog.yaml by dev/changelog.mts — do not edit.
//
// The newest releases, in the page's own bundle so the /news document says what
// changed without waiting for a fetch. The rest of the list is fetched.

import type { Release } from "./changelog";

export const LATEST_RELEASES: Release[] = [
    {
        date: "2026-12-23",
        label: null,
        entries: [
            {
                body: "**The rhythm trainer credits your taps in the order you played them.** Two taps near\ntwo close notes could be counted the wrong way round, so the first note read as very\nlate, the second as early, and the tempo graph left that note out. Each tap now\ncounts for the notes in the order you tapped.",
                twip: true,
            },
        ],
    },
    {
        date: "2026-12-18",
        label: null,
        entries: [
            {
                body: "**When your device is too full to save, Klimpi says so.** Shelving a piece in a\nreview, finishing an ear drill and tuning the microphone used to report success even\nwhen the browser kept nothing. They now tell you it wasn't saved, and a shelved piece\nstays in your review until it really is. A backup file that can no longer be read\nwhen you restore it now says so too, instead of nothing happening.",
                twip: true,
            },
            {
                body: "**The privacy policy names the language cookie.** It said Klimpi sets no cookies, but\nthe language you pick is kept in one, and your browser sends it along so the start\npage opens in that language. The policy now says what the cookie holds, how long it\nlasts and where it goes.",
                twip: true,
            },
            {
                body: '**The fermata example finishes before you can play it again.** In the glossary, the\nplay buttons came back while the held note was still ringing, so pressing "Hear it\nplain" straight away laid the plain version over the pause you were meant to compare\nit with. The buttons now wait until the held note has stopped.',
                twip: true,
            },
        ],
    },
];
