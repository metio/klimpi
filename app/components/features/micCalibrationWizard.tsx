// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useReducer } from "react";
import {
    beginCalibration,
    type CalibrationSample,
    type CalibrationState,
    type CalibrationStep,
    deriveCalibration,
    heardNote,
    nextStep,
    observe,
    stepProgress,
    stepReady,
} from "../../../core/micCalibration";
import { calibrationHolds } from "../../../core/microphone";
import { useLatest } from "../../hooks/useLatest";
import { useNoteNaming } from "../../hooks/useNoteNaming";
import { MIC_FAILURE_MESSAGE } from "../../lib/micFailureMessage";
import { pitchName } from "../../lib/noteNames";
import { useMidiConnection } from "../../contexts/midi";
import { useScheduler } from "../../contexts/services";
import { usePrefs } from "../../hooks/usePrefs";
import { m } from "../../paraglide/messages.js";
import { Button } from "../ui/button";

// A guided setup that tunes the pitch detector to the player's own room, piano
// and microphone: it asks for quiet, then for a named note, then for a soft and
// a firm strike, and folds what it hears into a saved calibration. Each step
// fills on its own and hands off after a beat, so the player just follows along.
// The heavy lifting is the pure state machine in core/micCalibration; this drives
// it off the microphone and paints where the run is.

// Middle C — the anchor for the octave check. Named on screen so a beginner
// knows exactly which key to strike.
const TARGET_NOTE = 60;

// The measuring steps in order (everything before `done`), for the "Step 2 of 4"
// counter and the per-step copy.
const STEPS: CalibrationStep[] = ["quiet", "note", "soft", "loud"];

// A satisfied step lingers briefly so its "got it" reads before the next begins.
const DWELL_MS = 800;

const STEP_MESSAGE: Record<CalibrationStep, () => string> = {
    quiet: m.mic_calibrate_quiet,
    note: m.mic_calibrate_note,
    soft: m.mic_calibrate_soft,
    loud: m.mic_calibrate_loud,
    done: m.mic_calibrate_done,
};

const PANEL =
    "space-y-4 rounded-xl border border-accent-line bg-accent-surface/60 p-4 dark:bg-accent-surface/40";

// Where the panel is. `done` holds no microphone: the run let go of it as it finished.
type Wizard =
    | { kind: "closed" }
    | { kind: "running"; run: CalibrationState }
    // `kept` is the write's verdict, so the panel says "saved" only when it is.
    | { kind: "done"; kept: boolean };

type WizardEvent =
    | { kind: "begin" }
    | { kind: "sample"; sample: CalibrationSample }
    | { kind: "advanced" }
    | { kind: "finished"; kept: boolean }
    | { kind: "closed" };

function stepWizard(state: Wizard, event: WizardEvent): Wizard {
    switch (event.kind) {
        case "begin":
            return { kind: "running", run: beginCalibration(TARGET_NOTE) };
        case "sample":
            return state.kind === "running"
                ? { kind: "running", run: observe(state.run, event.sample) }
                : state;
        case "advanced":
            return state.kind === "running" ? { kind: "running", run: nextStep(state.run) } : state;
        case "finished":
            return state.kind === "running" ? { kind: "done", kept: event.kept } : state;
        case "closed":
            return { kind: "closed" };
    }
}

export function MicCalibrationWizard() {
    const { mic, startCalibration, leaveCalibration } = useMidiConnection();
    const { prefs, update } = usePrefs();
    const scheduler = useScheduler();
    const naming = useNoteNaming();
    const [wizard, dispatch] = useReducer(stepWizard, { kind: "closed" });

    const begin = () => {
        dispatch({ kind: "begin" });
        startCalibration((sample) => dispatch({ kind: "sample", sample }));
    };

    const cancel = () => {
        dispatch({ kind: "closed" });
        leaveCalibration();
    };

    // Let go of the microphone if the panel unmounts mid-run (navigating away). A capture
    // that is not calibration's is left alone by leaveCalibration itself.
    useEffect(() => leaveCalibration, [leaveCalibration]);

    // Hand off to the next step once the current one has heard enough, after a
    // short dwell so the confirmation is visible. Only while the microphone is there: a
    // capture that went away ends the run where it stands.
    const ready = wizard.kind === "running" && mic.kind === "calibrating" && stepReady(wizard.run);
    const advance = useLatest(() => {
        if (wizard.kind !== "running") {
            return;
        }
        if (nextStep(wizard.run).step !== "done") {
            dispatch({ kind: "advanced" });
            return;
        }
        // Saved before the microphone is let go, so that live listening comes back with
        // the new tuning.
        const kept = update({ micCalibration: deriveCalibration(wizard.run) });
        leaveCalibration();
        dispatch({ kind: "finished", kept });
    });
    useEffect(() => {
        if (!ready) {
            return;
        }
        const id = scheduler.after(DWELL_MS, () => advance.current());
        return () => scheduler.cancel(id);
        // `ready` alone drives this: it dips to false at every step change (the new
        // step's collector starts empty), so a fresh step always re-arms the dwell.
    }, [ready, scheduler]);

    const calibrated = prefs.micCalibration !== null;

    // A run whose microphone went to somebody else has nothing left to measure with, so
    // the way in is offered again.
    if (wizard.kind === "closed" || (wizard.kind === "running" && !calibrationHolds(mic))) {
        return (
            <div className="space-y-2">
                <Button variant={calibrated ? "secondary" : "primary"} onClick={begin}>
                    {calibrated ? m.mic_calibrate_redo() : m.mic_calibrate_start()}
                </Button>
                {calibrated && <p className="text-sm text-muted">{m.mic_calibrate_saved()}</p>}
            </div>
        );
    }

    if (wizard.kind === "done") {
        return (
            <div className={PANEL}>
                <div className="space-y-3 text-center">
                    <p className="text-lg font-semibold text-ink">{m.mic_calibrate_done()}</p>
                    <p className="text-sm text-muted">
                        {wizard.kept ? m.mic_calibrate_saved() : m.mic_calibrate_not_saved()}
                    </p>
                    <Button variant="primary" onClick={() => dispatch({ kind: "closed" })}>
                        {m.mic_calibrate_finish()}
                    </Button>
                </div>
            </div>
        );
    }

    if (mic.kind === "failed") {
        return (
            <div className={PANEL}>
                <div className="space-y-3">
                    <p className="text-sm text-body" role="status">
                        {MIC_FAILURE_MESSAGE[mic.reason]()}
                    </p>
                    <Button variant="secondary" onClick={cancel}>
                        {m.mic_calibrate_cancel()}
                    </Button>
                </div>
            </div>
        );
    }

    const { run } = wizard;
    const stepIndex = STEPS.indexOf(run.step);
    const heard = heardNote(run);

    return (
        <div className={PANEL}>
            <div className="space-y-3">
                <p className="text-xs font-medium uppercase tracking-wide text-accent-strong">
                    {m.mic_calibrate_step({ current: stepIndex + 1, total: STEPS.length })}
                </p>
                <p className="text-base text-ink" role="status" aria-live="polite">
                    {STEP_MESSAGE[run.step]()}
                </p>
                {run.step === "note" && (
                    <div className="flex items-center gap-3">
                        <span className="rounded-md bg-raised px-3 py-1.5 font-mono text-lg font-semibold text-accent-deep shadow-sm">
                            {pitchName(TARGET_NOTE, naming)}
                        </span>
                        {heard !== null && (
                            <span className="text-sm font-medium text-success">
                                {m.mic_calibrate_heard()}
                            </span>
                        )}
                    </div>
                )}
                <div
                    className="h-2 overflow-hidden rounded-full bg-accent-fill"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(stepProgress(run) * 100)}
                >
                    <div
                        className="h-full rounded-full bg-accent transition-[width]"
                        style={{ width: `${Math.round(stepProgress(run) * 100)}%` }}
                    />
                </div>
                <Button variant="ghost" onClick={cancel}>
                    {m.mic_calibrate_cancel()}
                </Button>
            </div>
        </div>
    );
}
