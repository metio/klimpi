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
                body: "**The cursor stays with you when the page changes shape.** Turning your phone,\nscrolling until the browser bar folds away, or switching the finger numbers or note\ncolours in the middle of a run could make the cursor vanish or jump back to the\nstart. It now stays on the note you had reached, in Practice, Keep up and Listen\nalike, and a bar you tapped to start from stays chosen.",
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
                body: '**The microphone panel no longer says it is listening when it isn\'t.** Turning the\nmicrophone on twice in quick succession, with the second try refused, could leave\nthe panel reading "listening" with no microphone open. It now shows the outcome of\nyour latest try.',
                twip: true,
            },
            {
                body: '**The fermata example finishes before you can play it again.** In the glossary, the\nplay buttons came back while the held note was still ringing, so pressing "Hear it\nplain" straight away laid the plain version over the pause you were meant to compare\nit with. The buttons now wait until the held note has stopped.',
                twip: true,
            },
        ],
    },
];
