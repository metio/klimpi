// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { CalibrationSample } from "../../core/micCalibration";
import type { MicCalibration, PitchEvent } from "../../core/pitch";
import type { PitchInput, PitchStartOptions, PitchStartResult } from "../ports/pitchInput";

// A hand-cranked microphone for tests: `emit` plays a detected note into
// whatever is listening, `emitSample` feeds the raw telemetry the calibration
// wizard reads, `end` takes the microphone away mid-capture, and the start outcome is
// scriptable so denied/error paths are one line to exercise.
export type FakePitch = PitchInput & {
    emit(event: PitchEvent): void;
    emitSample(sample: CalibrationSample): void;
    // The capture goes away by itself, as when the microphone is unplugged.
    end(): void;
    // What every start() after this comes to.
    willAnswer(result: PitchStartResult): void;
    listening(): boolean;
    // The calibration the last start() was handed, for asserting the live path
    // received the player's tuning.
    lastCalibration(): MicCalibration | undefined;
};

export function fakePitch(initial: PitchStartResult = "listening"): FakePitch {
    let result = initial;
    let listener: ((event: PitchEvent) => void) | null = null;
    let sampler: ((sample: CalibrationSample) => void) | null = null;
    let ended: (() => void) | null = null;
    let calibration: MicCalibration | undefined;
    const drop = () => {
        listener = null;
        sampler = null;
        ended = null;
    };
    return {
        supported: () => true,
        async start(onEvent, options?: PitchStartOptions) {
            // The real adapter closes the running capture before it asks for a new one.
            drop();
            if (result === "listening") {
                listener = onEvent;
                sampler = options?.onSample ?? null;
                ended = options?.onEnded ?? null;
                calibration = options?.calibration;
            }
            return result;
        },
        stop: drop,
        emit(event) {
            listener?.(event);
        },
        emitSample(sample) {
            sampler?.(sample);
        },
        end() {
            const report = ended;
            drop();
            report?.();
        },
        willAnswer(next) {
            result = next;
        },
        listening: () => listener !== null,
        lastCalibration: () => calibration,
    };
}
