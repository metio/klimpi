// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// The compose page's transport: what the page is doing with time. It counts a player in,
// keeps the click going for them to record to, or plays the take back, and never two of
// those at once. Every transition is a pure function of the state and the event, so which
// one wins is decided here and testable without a clock.

// `in-time` is the stretch after a count-in's downbeat: its click runs on for the player
// to record to. Recording itself is no phase, because capture is always on.
type TransportPhase = "idle" | "counting-in" | "in-time" | "playing";

export type TransportState = {
    readonly phase: TransportPhase;
    // Where the last count-in laid its grid on the audio clock; null until one has, or
    // where there is no audio clock to lay it on. It outlives the count-in on purpose: a
    // metronome the player switched on themselves goes on clicking on that grid, and
    // taking the anchor away would make the pulse jump.
    readonly anchor: number | null;
};

export const IDLE_TRANSPORT: TransportState = { phase: "idle", anchor: null };

export type TransportEvent =
    | { type: "count-in"; anchor: number | null }
    // The bar of lead-in is over.
    | { type: "downbeat" }
    | { type: "play" }
    // The take played to its end.
    | { type: "ran-out" }
    // The take was cut back under the player — to a checkpoint, or to nothing — and they
    // are about to play the tail again.
    | { type: "rewind" }
    | { type: "stop" };

function inPhase(state: TransportState, phase: TransportPhase): TransportState {
    return state.phase === phase ? state : { ...state, phase };
}

// An event that changes nothing returns the state it was given, which is how a caller
// tells that a second Count in was refused.
export function transportAfter(state: TransportState, event: TransportEvent): TransportState {
    switch (event.type) {
        case "count-in":
            return state.phase === "counting-in"
                ? state
                : { phase: "counting-in", anchor: event.anchor };
        case "downbeat":
            return state.phase === "counting-in" ? inPhase(state, "in-time") : state;
        case "play":
            return inPhase(state, "playing");
        case "ran-out":
            return state.phase === "playing" ? inPhase(state, "idle") : state;
        case "rewind":
            // Retrying the tail is what a checkpoint is for, so a player who has been
            // counted in keeps the click.
            return state.phase === "in-time" ? state : inPhase(state, "idle");
        case "stop":
            return inPhase(state, "idle");
    }
}

// Whether the count-in's own click sounds, whatever the player's metronome switch says.
export function clickRuns(state: TransportState): boolean {
    return state.phase === "counting-in" || state.phase === "in-time";
}
