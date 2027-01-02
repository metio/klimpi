// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { MicState } from "../../../core/microphone";
import { MIC_DEVICE } from "../../../core/midi";
import { useNoteNaming } from "../../hooks/useNoteNaming";
import { MIC_FAILURE_MESSAGE } from "../../lib/micFailureMessage";
import { pitchName } from "../../lib/noteNames";
import { useMidiConnection, useMidiInput } from "../../contexts/midi";
import { useState } from "react";
import { m } from "../../paraglide/messages.js";
import { Button } from "../ui/button";
import { MicCalibrationWizard } from "./micCalibrationWizard";

// What the panel says beside its button.
function statusText(mic: MicState): string | null {
    switch (mic.kind) {
        case "unsupported":
        case "off":
            return null;
        case "starting":
            return m.mic_requesting();
        case "live":
            return m.mic_listening();
        case "calibrating":
            return m.mic_calibrating();
        case "failed":
            // The wizard shows its own failures, right below.
            return mic.by === "live" ? MIC_FAILURE_MESSAGE[mic.reason]() : null;
    }
}

// Hear an acoustic piano and confirm it works: the listen button, the state of
// the microphone, and a live read-out of the last note Klimpi heard — so a
// player can strike a key and see it recognized before starting a piece.
// Settings hides this whole block where no microphone API exists.
export function MicConnect() {
    const { mic, startMic, stopMic } = useMidiConnection();
    const naming = useNoteNaming();
    const [heard, setHeard] = useState<number | null>(null);

    useMidiInput({
        onNoteOn: (event) => {
            if (event.device === MIC_DEVICE) {
                setHeard(event.note);
            }
        },
    });

    const listening = mic.kind === "live";
    return (
        <div className="space-y-3">
            <div className="flex items-center gap-3">
                <Button
                    variant={listening ? "secondary" : "primary"}
                    disabled={mic.kind === "starting" || mic.kind === "calibrating"}
                    onClick={listening ? stopMic : startMic}
                >
                    {listening ? m.mic_stop() : m.mic_listen()}
                </Button>
                <span className="text-sm text-muted">{statusText(mic)}</span>
            </div>

            {listening && (
                <p className="text-sm text-body" role="status">
                    {heard === null ? (
                        m.mic_play_something()
                    ) : (
                        <>
                            {m.mic_heard()}{" "}
                            <span className="rounded-md bg-accent-fill px-2 py-1 font-mono text-sm text-accent-deep">
                                {pitchName(heard, naming)}
                            </span>
                        </>
                    )}
                </p>
            )}

            {/* Tuning is its own guided flow: it takes over the microphone to
            measure the room and gives it back afterwards, so it lives below the
            plain listen check rather than running alongside it. */}
            <div className="border-line border-t pt-3">
                <p className="mb-2 text-sm text-muted">{m.mic_calibrate_lead()}</p>
                <MicCalibrationWizard />
            </div>
        </div>
    );
}
