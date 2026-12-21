// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Generated from changelog.yaml by dev/changelog.mts — do not edit.
//
// The newest releases, in the page's own bundle so the /news document says what
// changed without waiting for a fetch. The rest of the list is fetched.

import type { Release } from "./changelog";

export const LATEST_RELEASES: Release[] = [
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
    {
        date: "2026-12-17",
        label: null,
        entries: [
            {
                body: "**A take too long for a link says so instead of sending an empty one.** A very long\nimprovisation on Compose made a share link the page could not open again, so a friend\nwho followed it saw an empty staff. Compose now tells you the take is too long for a\nlink, and the MIDI and MusicXML downloads still carry all of it.",
                twip: true,
            },
            {
                body: "**An assignment's name and step notes stop where saving would cut them.** Past 200\ncharacters the extra text used to vanish quietly on save. The fields now stop taking\ntext at that length, so what you see is what your students get.",
                twip: true,
            },
            {
                body: "**Restart during a sight-read starts a clean cold read.** Pressing Restart partway\nthrough a sight-read kept the old run listening while you studied the piece again,\nso notes you tried out then could finish it, record a short run in its place and\nleave the real read that followed unscored. The old run now stops the moment you\npress Restart, and the read after the countdown is the one that counts.",
                twip: true,
            },
            {
                body: "**A piece we fix reaches you too.** When a score had a note below the keyboard, we\ncorrected it, but a device that had opened the piece before kept the broken copy for\ngood. A piece now checks for a newer copy each time you open it, and one you have\nopened still opens with no connection. Klimpi's offline copy also stops growing with\nevery update: it keeps what the current version uses and lets the rest go.",
                twip: true,
            },
        ],
    },
];
