// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useTimerChain } from "./useTimerChain";
import { useLatest } from "./useLatest";
import { useCallback, useEffect, useRef, useState } from "react";
import {
    clickRuns,
    IDLE_TRANSPORT,
    transportAfter,
    type TransportEvent,
    type TransportState,
} from "../../core/composeTransport";
import type { RecordedNote } from "../../core/composition";
import { tailMs } from "../../core/recording";
import { useAudioEngine, useScheduler } from "../contexts/services";
import { useOwnedStrikes } from "./useOwnedStrikes";
import { useSynth } from "./useSynth";

type TransportOptions = {
    notes: readonly RecordedNote[];
    tempo: number;
    beatsPerBar: number;
    // The downbeat a completed count-in lands on: the moment to anchor the
    // recording clock.
    onDownbeat: (nowMs: number) => void;
};

// The compose page's transport: replaying the take through the synth, and the
// one-bar count-in. What either may interrupt is decided in core; this hook holds
// the result and does what it asks of the clock and the synth. Both schedule
// timeouts into one pool, so whatever ends one — the other starting, a stop, the
// page going away — cancels all of it: a count-in left to fire after a clear would
// re-anchor the recording clock under the player, or on an unmounted page.
export function useCompositionTransport({
    notes,
    tempo,
    beatsPerBar,
    onDownbeat,
}: TransportOptions) {
    // The take's notes are struck through this, so stopping takes back what playback struck —
    // a note held for seconds in the take would otherwise ring on after Stop — and never a
    // note the player is sounding on the keys.
    const { playNote, silence } = useOwnedStrikes(useSynth(), "compose playback");
    const scheduler = useScheduler();
    const audio = useAudioEngine();
    // Held in a ref and mirrored into React state: an event is judged against the state
    // the last one left, not the one last rendered, and scheduling from inside a state
    // updater would arm everything twice under StrictMode.
    const stateRef = useRef<TransportState>(IDLE_TRANSPORT);
    const [state, setState] = useState<TransportState>(IDLE_TRANSPORT);
    // Whether the event changed anything.
    const send = useCallback((event: TransportEvent): boolean => {
        const next = transportAfter(stateRef.current, event);
        const changed = next !== stateRef.current;
        stateRef.current = next;
        setState(next);
        return changed;
    }, []);
    // One pool of timers, cleared together — useTimerChain already owns that, including
    // releasing what is still scheduled when the page goes away.
    const timers = useTimerChain();

    // Ends what is scheduled and what playback already struck.
    const cut = useCallback(() => {
        timers.clear();
        silence();
    }, [timers, silence]);

    const stop = useCallback(() => {
        cut();
        send({ type: "stop" });
    }, [cut, send]);

    // The take was cut back to be played on from: playback and a pending count-in end,
    // the click of a finished one runs on.
    const rewind = useCallback(() => {
        cut();
        send({ type: "rewind" });
    }, [cut, send]);

    // Leaving the page is a stop too. The timers go with useTimerChain; the notes already
    // struck are on the audio clock, which outlives the page.
    useEffect(() => silence, [silence]);

    const play = useCallback(() => {
        if (notes.length === 0) {
            stop();
            return;
        }
        cut();
        send({ type: "play" });
        for (const note of notes) {
            timers.push(() => {
                playNote(note.pitch, {
                    velocity: note.velocity,
                    duration: Math.max(0.05, note.durationMs / 1000),
                });
            }, note.startMs);
        }
        // Nothing is cut when the take runs out, so its last note rings.
        timers.push(() => send({ type: "ran-out" }), tailMs(notes) + 200);
    }, [notes, playNote, stop, cut, send, timers]);

    // Click one bar of lead-in, then hand the downbeat to the recorder so what's
    // played next sits on the grid, appending after any existing tail.
    const onDownbeatRef = useLatest(onDownbeat);
    const countIn = useCallback(() => {
        const start = audio.now();
        // The grid is laid on the audio clock, where the clicks are: the first click lands
        // a tenth of a second out — the metronome's own lead — and the downbeat one bar
        // after it. Timing the downbeat from the moment this was called instead put the
        // recorder's zero a tenth of a second and a render ahead of the click the player
        // was counting on, and every note they placed on a click recorded late.
        //
        // With no audio clock to lay a grid on, a bar of wall-clock time is all there is.
        const lead = start === null ? 0 : 0.1;
        const anchor = start === null ? null : start + lead;
        if (!send({ type: "count-in", anchor })) {
            return;
        }
        cut();
        timers.push(
            () => {
                send({ type: "downbeat" });
                onDownbeatRef.current(scheduler.now());
            },
            (lead + beatsPerBar * (60 / tempo)) * 1000,
        );
    }, [beatsPerBar, tempo, scheduler, audio, timers, cut, send]);

    return {
        playing: state.phase === "playing",
        countingIn: state.phase === "counting-in",
        // The count-in's click: through the bar of lead-in and on past the downbeat.
        clicking: clickRuns(state),
        anchor: state.anchor,
        play,
        stop,
        rewind,
        countIn,
    };
}
