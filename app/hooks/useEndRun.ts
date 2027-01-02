// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef } from "react";

// Ending a run, in the order the parts have to be ended in.
//
// The play surface can be left three ways — the ✕, Esc, or a finished run dropping out
// of full screen — and all of them arrive here as the surface going quiet. Stopping
// hides the cursor and never rewinds it, so coming back to Practice or Listen picks up
// from the same place.
//
// The sequence is not arbitrary, and two steps in it are load-bearing:
//
//   - The owed grade and take are settled BEFORE the surface is released. Both wait for
//     the last key to come up, so a player who stepped out while still holding the final
//     note would lose the recording if these swapped.
//   - The release takes the surface from whoever holds it, a sight-read's study included.
//     Its countdown would otherwise run out on a surface the player had left, and start
//     the run there.
//
// The rest is tidying that has no order of its own — put the score back the way a
// resting page expects it, and let nothing keep sounding that was cut off.
//
// What was cut off depends on whether anything was still playing. A stage closed on a
// run, a play-along or Listen still under way interrupts them, and everything they struck
// goes. A stage that closes because the run played to its end has nothing left to
// interrupt: the notes still sounding are the piece's last, the other hand's closing bars
// and the finishing flourish among them, and they ring out the way Listen's last notes do.
// Leaving the page is always an interruption.

export type EndRunOptions = {
    // True while the surface is live. The run ends on the edge down to false.
    active: boolean;
    // Whether a run, a play-along or Listen was still under way. Read before anything
    // below stops them, which is what makes it false.
    stillPlaying: () => boolean;
    // Grade a finished run that is still waiting for the player to let go. Without it, a
    // run whose last chord is held while the player walks away would never be graded.
    gradeOwedRun: () => void;
    // Take the recording if one is still owed.
    saveOwedTake: () => void;
    // Stop whatever holds the surface. `ringOut` when the run reached its end: its other
    // hand's last notes are the piece.
    release: (options: { ringOut: boolean }) => void;
    // Put back whatever the run hid: blanked noteheads, vanished bars.
    restoreScore: () => void;
    // Silence the guide voices and anything still lit on a connected instrument, and,
    // unless `ringOut`, every note still sounding.
    silence: (options: { ringOut: boolean }) => void;
};

export function useEndRun(options: EndRunOptions): void {
    const latest = useRef(options);
    latest.current = options;

    useEffect(() => {
        if (options.active) {
            return;
        }
        const o = latest.current;
        const ringOut = !o.stillPlaying();
        // Before the take: a run left with a key still down has not been graded yet, and
        // the take reads the grade at save time.
        o.gradeOwedRun();
        o.saveOwedTake();
        o.release({ ringOut });
        o.restoreScore();
        o.silence({ ringOut });
    }, [options.active]);

    // The audio engine's voices outlive this component — it is a module singleton — so
    // navigating away from the play route has to silence them too. The effect above
    // only fires on the surface going quiet, never on unmount.
    useEffect(() => () => latest.current.silence({ ringOut: false }), []);
}
