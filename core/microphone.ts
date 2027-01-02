// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Who holds the microphone. There is one device and two askers, live listening and the
// calibration wizard, and opening it for one closes it for the other. So the phase and its
// owner are one value, and `stepMic` is the only thing that decides what comes next: no
// asker can stop a capture that is not its own.

// What a request for the device came to. "idle" is one that was called off while the
// browser was still asking.
export type MicStartResult = "listening" | "denied" | "error" | "idle";

// "ended" is a capture that was running and went away by itself: the microphone was
// unplugged, or its permission revoked.
export type MicFailure = "denied" | "error" | "ended";

// What calibration gives back when it lets go.
type MicBefore = "off" | "live";

type Asker = { by: "live" } | { by: "calibration"; before: MicBefore };

// `attempt` identifies the newest request for the device. It rises with every request and
// with nothing else, which is how an answer to an older one is told apart and ignored.
export type MicState = { attempt: number } & (
    | { kind: "unsupported" }
    | { kind: "off" }
    | ({ kind: "starting" } & Asker)
    | { kind: "live" }
    | { kind: "calibrating"; before: MicBefore }
    | ({ kind: "failed"; reason: MicFailure } & Asker)
);

export type MicEvent =
    | { kind: "unsupported" }
    | { kind: "listen-requested" }
    | { kind: "stop-requested" }
    | { kind: "calibration-requested" }
    // The wizard is through with the microphone: finished, cancelled or unmounted.
    | { kind: "calibration-left" }
    | { kind: "settled"; attempt: number; result: MicStartResult }
    | { kind: "ended"; attempt: number }
    // The whole app lets go of the microphone.
    | { kind: "released" };

// What the caller does to the device after a transition.
export type MicEffect = "none" | "open-live" | "open-calibration" | "close";

export type MicStep = { state: MicState; effect: MicEffect };

export const MIC_OFF: MicState = { kind: "off", attempt: 0 };

const LIVE: Asker = { by: "live" };

// Who asked for the capture a state is about, or null where nobody is asking.
function askerOf(state: MicState): Asker | null {
    switch (state.kind) {
        case "unsupported":
        case "off":
            return null;
        case "live":
            return LIVE;
        case "calibrating":
            return { by: "calibration", before: state.before };
        case "starting":
        case "failed":
            return state.by === "live" ? LIVE : { by: "calibration", before: state.before };
    }
}

// Whether the microphone is calibration's, a refusal it has yet to show included.
export function calibrationHolds(state: MicState): boolean {
    return askerOf(state)?.by === "calibration";
}

function open(state: MicState, asker: Asker): MicStep {
    return {
        state: { kind: "starting", attempt: state.attempt + 1, ...asker },
        effect: asker.by === "live" ? "open-live" : "open-calibration",
    };
}

function close(state: MicState): MicStep {
    return { state: { kind: "off", attempt: state.attempt }, effect: "close" };
}

function fail(state: MicState, asker: Asker, reason: MicFailure): MicStep {
    return { state: { kind: "failed", attempt: state.attempt, reason, ...asker }, effect: "none" };
}

// An event a state has no answer to returns that very state, so a caller can tell that
// nothing happened by identity.
export function stepMic(state: MicState, event: MicEvent): MicStep {
    const ignored: MicStep = { state, effect: "none" };
    if (state.kind === "unsupported") {
        return ignored;
    }
    const { attempt } = state;
    const asker = askerOf(state);
    switch (event.kind) {
        case "unsupported":
            return { state: { kind: "unsupported", attempt }, effect: "none" };
        case "listen-requested":
            return state.kind === "off" || state.kind === "failed" ? open(state, LIVE) : ignored;
        case "stop-requested":
            return state.kind === "live" || (state.kind === "starting" && state.by === "live")
                ? close(state)
                : ignored;
        case "calibration-requested": {
            if (asker?.by === "calibration") {
                return open(state, asker);
            }
            // A live start still waiting for its answer counts as live: the player asked
            // for it. One that failed has nothing to come back to.
            const before = state.kind === "live" || state.kind === "starting" ? "live" : "off";
            return open(state, { by: "calibration", before });
        }
        case "calibration-left":
            if (asker?.by !== "calibration") {
                return ignored;
            }
            return asker.before === "live" ? open(state, LIVE) : close(state);
        case "settled":
            if (state.kind !== "starting" || asker === null || event.attempt !== attempt) {
                return ignored;
            }
            switch (event.result) {
                case "listening":
                    return {
                        state:
                            asker.by === "live"
                                ? { kind: "live", attempt }
                                : { kind: "calibrating", attempt, before: asker.before },
                        effect: "none",
                    };
                case "denied":
                case "error":
                    return fail(state, asker, event.result);
                case "idle":
                    // The wizard has a panel open that waits for samples, so a capture
                    // that never came has to be said there.
                    return asker.by === "live"
                        ? { state: { kind: "off", attempt }, effect: "none" }
                        : fail(state, asker, "error");
            }
            break;
        case "ended":
            return asker === null || state.kind === "failed" || event.attempt !== attempt
                ? ignored
                : fail(state, asker, "ended");
        case "released":
            return close(state);
    }
}
