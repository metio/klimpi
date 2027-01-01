// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AidPrefs } from "../../core/readingLevel";
import {
    DEFAULT_STUDY_SECONDS,
    sightReadAids,
    type StudySeconds,
    studyRemaining,
} from "../../core/sightRead";
import { useScheduler } from "../contexts/services";

// Sight-read mode's session state: whether the mode is on, how long the score can be
// studied first, whether bars vanish behind the run, and the countdown itself.
//
// Session state rather than a saved preference — like keep-up and the duet. Sight
// reading is something you decide to do to a particular piece today, and a mode that
// silently persisted would strip a beginner's aids on their next visit with no
// explanation.
export type SightRead = {
    on: boolean;
    setOn: (on: boolean) => void;
    studySeconds: StudySeconds;
    setStudySeconds: (seconds: StudySeconds) => void;
    vanish: boolean;
    setVanish: (vanish: boolean) => void;
    // Seconds left to study, or null when no countdown is running.
    countdown: number | null;
    // Start the study countdown. Resolves true once it runs out, and at once when the
    // mode is off, so a caller can await it before every run without branching. Resolves
    // false when it is cancelled, replaced or unmounted: the run it was for is not to start.
    study: () => Promise<boolean>;
    // Abandon a countdown in progress — leaving the mode, or stopping the run.
    cancel: () => void;
    // The aids a run reads with: the sight-reader rung while the mode is on, the
    // player's own settings otherwise.
    aids: AidPrefs;
};

const TICK_MS = 200;

export function useSightRead(saved: AidPrefs): SightRead {
    const scheduler = useScheduler();
    const [on, setOn] = useState(false);
    const [studySeconds, setStudySeconds] = useState<StudySeconds>(DEFAULT_STUDY_SECONDS);
    const [vanish, setVanish] = useState(true);
    const [countdown, setCountdown] = useState<number | null>(null);
    // The study in progress: its ticking handle, and the promise it answers.
    const studyRef = useRef<{ tick: number; resolve: (ranOut: boolean) => void } | null>(null);

    // End the study in progress and take the count off screen. The count reaching zero, a
    // cancel and a newer study all end it here; only the first lets the run start.
    const settle = useCallback(
        (ranOut: boolean) => {
            const study = studyRef.current;
            studyRef.current = null;
            if (study) {
                scheduler.cancel(study.tick);
                study.resolve(ranOut);
            }
            setCountdown(null);
        },
        [scheduler],
    );

    const cancel = useCallback(() => settle(false), [settle]);

    // Leaving the mode, or unmounting mid-countdown, must not strand a countdown on
    // screen or leave a timer running against a gone component.
    useEffect(() => {
        if (!on) {
            cancel();
        }
    }, [on, cancel]);
    useEffect(() => cancel, [cancel]);

    const study = useCallback(() => {
        if (!on || studySeconds <= 0) {
            return Promise.resolve(true);
        }
        // A countdown already running is replaced, not joined: only the newest handle is
        // ever cancelled, so the one it replaces has to go here or it ticks on for good.
        settle(false);
        const startedAt = scheduler.now();
        setCountdown(studySeconds);
        return new Promise<boolean>((resolve) => {
            const tick = scheduler.every(TICK_MS, () => {
                const left = studyRemaining(scheduler.now() - startedAt, studySeconds);
                setCountdown(left);
                if (left <= 0) {
                    settle(true);
                }
            });
            studyRef.current = { tick, resolve };
        });
    }, [on, studySeconds, scheduler, settle]);

    // The aids in force, one object for as long as the mode and the saved aids hold — a
    // fresh one per render was what kept the play session's setup context from holding.
    const aids = useMemo(() => (on ? sightReadAids() : saved), [on, saved]);
    return useMemo(
        () => ({
            on,
            setOn,
            studySeconds,
            setStudySeconds,
            vanish,
            setVanish,
            countdown,
            study,
            cancel,
            aids,
        }),
        [on, studySeconds, vanish, countdown, study, cancel, aids],
    );
}
