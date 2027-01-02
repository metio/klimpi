// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Generated from changelog.yaml by dev/changelog.mts — do not edit.
//
// The newest releases, in the page's own bundle so the /news document says what
// changed without waiting for a fetch. The rest of the list is fetched.

import type { Release } from "./changelog";

export const LATEST_RELEASES: Release[] = [
    {
        date: "2027-01-02",
        label: null,
        entries: [
            {
                body: "**Tuning to your piano gives the microphone back.** If Klimpi was already listening\nwhen you started the tune-up, it went deaf once you finished or cancelled; it now\npicks up where it was, with the new tuning. The Stop button beside it, which left the\ntune-up waiting forever, rests until you're through. And if the microphone is\nunplugged, Klimpi says so instead of looking as if it still hears you.",
                twip: true,
            },
            {
                body: "**Listen takes over from a sight-read's study time.** Pressing Listen while the\ncountdown ran played the piece with the countdown still up, and a run could begin by\nitself after you stopped listening. Now the countdown goes when Listen starts, and\nthe next run waits until you press Practice. A tap on the score also leaves your\nplace alone while you study it, and while a keep-up run is going.",
                twip: true,
            },
            {
                body: "**The cursor stays with you when the page changes shape.** Turning your phone,\nscrolling until the browser bar folds away, or switching the finger numbers or note\ncolours in the middle of a run could make the cursor vanish or jump back to the\nstart. It now stays on the note you had reached, in Practice, Keep up and Listen\nalike, and a bar you tapped to start from stays chosen.",
                twip: true,
            },
            {
                body: "**Count in starts from silence in Compose.** Press it while your take is playing and\nthe playback stops, so the clicks are all you hear. Playing the take back ends the\ncount-in's clicks in turn, instead of letting them run on out of step with the music.",
                twip: true,
            },
            {
                body: "**The metronome in Compose stays how you set it.** A count-in used to switch it on,\nand leaving full screen switched it off even when you had turned it on yourself. The\ncount-in now brings its own click, which ends with full screen, and a metronome you\nswitched on goes on clicking when you leave.",
                twip: true,
            },
            {
                body: "**The rhythm trainer credits your taps in the order you played them.** Two taps near\ntwo close notes could be counted the wrong way round, so the first note read as very\nlate, the second as early, and the tempo graph left that note out. Each tap now\ncounts for the notes in the order you tapped.",
                twip: true,
            },
        ],
    },
    {
        date: "2026-12-29",
        label: null,
        entries: [
            {
                body: "**Scales, arpeggios and chords show their real grade.** Nearly every one of them said\nGrade 1 on its own page, whatever grade the library listed it under. The B major\nscale, a grade 7, was one of them. The page now shows the same grade as the library,\nand tapping it opens the shelf the exercise is on.",
                twip: true,
            },
            {
                body: '**"Last played" counts days the way you do.** On the Stats page, a piece you played\nlate last night said "Played today" the next morning, and one from the night before\nlast said one day ago. The repertoire list now counts calendar days, so last night is\nyesterday.',
                twip: true,
            },
            {
                body: "**Eleven pieces are no longer listed twice.** The limpid stream by Burgmüller, Air\nnapolitain by Czerny and nine others appeared both as a piece and as a study, in the\nlibrary and on their composer's page. Opening one could show it under another title,\nat 90 beats a minute in 4/4 whatever the score said. Each is now listed once, among\nthe pieces, with its own title, tempo and time signature.",
                twip: true,
            },
            {
                body: '**Two links that led to the wrong place are put right.** With nothing left to do\ntoday, "Browse the music" on the home page sent you to a page that no longer exists;\nit now opens the music catalogue. And the ? at the top of the ear trainer now opens\nthe help on ear training instead of the start of the help page.',
                twip: true,
            },
            {
                body: "**A slur that starts where another ends is played.** When one phrase ended and the\nnext began on the same note, Klimpi missed the second slur and played its notes\ndetached. Listen now joins both phrases.",
                twip: true,
            },
            {
                body: "**MusicXML files with odd values open and save properly.** A file with an impossible\ntempo used to open in Compose with all its notes piled up at the start; it now opens\nat a sensible tempo. And if your keyboard is shifted to notes far below a piano's\nlowest key, the MusicXML you download writes them an octave up, where other programs\ncan read them.",
                twip: true,
            },
        ],
    },
];
