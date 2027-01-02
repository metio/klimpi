// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useRef, useState } from "react";
import type { CalibrationSample } from "../../core/micCalibration";
import { MIC_OFF, type MicEvent, type MicState, stepMic } from "../../core/microphone";
import { KEYBOARD_VELOCITY, MIC_DEVICE } from "../../core/midi";
import type { PitchEvent } from "../../core/pitch";
import type { AudioEngine } from "../ports/audioEngine";
import type { PitchInput } from "../ports/pitchInput";
import type { Scheduler } from "../ports/scheduler";
import type { PrefsStore } from "../stores/prefsStore";

type EmitNote = (
    type: "noteon" | "noteoff",
    note: number,
    velocity: number,
    channel: number,
    device: string,
    timestamp: number,
) => void;

// The app's one microphone, as `core/microphone` decides who holds it: this performs the
// effects of each transition on the pitch port and feeds what the device answers back in.
// Live listening sends the notes it hears into the shared funnel through `emitNote`.
export function useMicrophone({
    pitch,
    audio,
    scheduler,
    prefsStore,
    emitNote,
}: {
    pitch: PitchInput;
    audio: AudioEngine;
    scheduler: Scheduler;
    prefsStore: PrefsStore;
    emitNote: EmitNote;
}) {
    // The state lives in the ref, because two events can arrive before a render and the
    // second has to see what the first decided; the React state mirrors it for rendering.
    const micRef = useRef<MicState>(MIC_OFF);
    const [mic, setMic] = useState<MicState>(MIC_OFF);

    // Microphone pitch events join the funnel carrying a loudness-derived velocity,
    // falling back to the keyboard's fixed one for an event without.
    const liveListener = useCallback(() => {
        // Notes the guard swallowed as our own speaker's echo, so their later
        // note-offs are swallowed too instead of releasing keys never pressed.
        const suppressed = new Set<number>();
        return (event: PitchEvent) => {
            if (event.kind === "on") {
                // The echo guard: while Listen playback, the metronome or the
                // completion flourish rings from the speaker, the detector will
                // hear it. A pitch (or its octave neighbour — the detector's one
                // characteristic slip) that WE recently synthesized is our own
                // sound coming back, not the player — drop it. Anything else
                // passes, so playing along over playback still works.
                const echoed = [event.note, event.note - 12, event.note + 12].some(
                    (candidate) => audio.recentlyStruck?.(candidate, 300) === true,
                );
                if (echoed) {
                    suppressed.add(event.note);
                    return;
                }
                // A genuine onset for a pitch still marked suppressed (its echo's
                // note-off has not arrived) must clear that mark, or the note-off
                // for THIS real note would be swallowed as the echo's and leave the
                // note stuck on. Clearing errs toward an early release over a stuck
                // key — the safer failure.
                suppressed.delete(event.note);
                emitNote(
                    "noteon",
                    event.note,
                    event.velocity ?? KEYBOARD_VELOCITY,
                    1,
                    MIC_DEVICE,
                    scheduler.now(),
                );
            } else {
                if (suppressed.delete(event.note)) {
                    return;
                }
                emitNote("noteoff", event.note, 0, 1, MIC_DEVICE, scheduler.now());
            }
        };
    }, [audio, emitNote, scheduler]);

    // The only writer of the state. `onSample` belongs to a calibration request and is
    // used by no other.
    const send = useCallback(
        (event: MicEvent, onSample?: (sample: CalibrationSample) => void) => {
            const { state, effect } = stepMic(micRef.current, event);
            micRef.current = state;
            setMic(state);
            const { attempt } = state;
            const onEnded = () => send({ kind: "ended", attempt });
            switch (effect) {
                case "none":
                    return;
                case "close":
                    pitch.stop();
                    return;
                case "open-live": {
                    // The player's own tuning, if they have run the wizard on this device,
                    // so the live detector hears their room's floor, octave and dynamics.
                    const calibration = prefsStore.load().micCalibration ?? undefined;
                    void pitch
                        .start(liveListener(), { calibration, onEnded })
                        .then((result) => send({ kind: "settled", attempt, result }));
                    return;
                }
                case "open-calibration":
                    // RAW — no tuning, no note funnel — streaming per-frame telemetry for
                    // the wizard to measure.
                    void pitch
                        .start(() => {}, { onSample, onEnded })
                        .then((result) => send({ kind: "settled", attempt, result }));
                    return;
            }
        },
        [pitch, prefsStore, liveListener],
    );

    useEffect(() => {
        if (!pitch.supported()) {
            send({ kind: "unsupported" });
        }
    }, [pitch, send]);
    // Leaving the app entirely releases the microphone; route changes keep it,
    // the same way the MIDI connection persists.
    useEffect(() => () => send({ kind: "released" }), [send]);

    const startMic = useCallback(() => send({ kind: "listen-requested" }), [send]);
    const stopMic = useCallback(() => send({ kind: "stop-requested" }), [send]);
    const startCalibration = useCallback(
        (onSample: (sample: CalibrationSample) => void) =>
            send({ kind: "calibration-requested" }, onSample),
        [send],
    );
    const leaveCalibration = useCallback(() => send({ kind: "calibration-left" }), [send]);

    return { mic, startMic, stopMic, startCalibration, leaveCalibration };
}
