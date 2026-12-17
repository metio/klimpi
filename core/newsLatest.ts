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
                body: "**When your device is too full to save, Klimpi says so.** Shelving a piece in a\nreview, finishing an ear drill and tuning the microphone used to report success even\nwhen the browser kept nothing. They now tell you it wasn't saved, and a shelved piece\nstays in your review until it really is. A backup file that can no longer be read\nwhen you restore it now says so too, instead of nothing happening.",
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
