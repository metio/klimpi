// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Who owns the play surface.
//
// Listen, a take's replay, a self-paced run, a play-along and the study before a sight-read
// all drive one cursor, one score and one set of keys, so only one of them can hold the
// surface. This names the holder, and decides for every request who holds it next and what
// has to stop first. The shell carries the stops out and starts the engine of the new owner.
//
// A finished run is no owner. Its result can stand while the surface is idle, or while
// Listen plays from the resting page.

export type SurfaceOwner =
    | { kind: "idle" }
    | { kind: "studying" }
    | { kind: "practising" }
    | { kind: "keepingUp" }
    | { kind: "listening" }
    | { kind: "replaying"; takeId: string };

// What can be running or sounding on the surface, each with one way to stop it. Listen and
// a replay share the playback transport.
export type SurfacePart = "study" | "playback" | "selfPaced" | "keepUp";

// `claim` numbers the tenure. Whatever arrives late, such as a playback reaching its end
// or a study running out, names the claim it was started under, and is refused once
// somebody else has held the surface since.
export type SurfaceState = { owner: SurfaceOwner; claim: number };

export type SurfaceRequest =
    | { kind: "listen" }
    | { kind: "restartListen" }
    | { kind: "replay"; takeId: string }
    // `study` when a sight-read's countdown comes before the run.
    | { kind: "practise"; study: boolean }
    | { kind: "keepUp" }
    // The study ran out, and the run it was for begins.
    | { kind: "begin"; claim: number }
    // The owner came to its end by itself, or could not start.
    | { kind: "end"; claim: number }
    // The player, or the surface closing, stops whatever holds it.
    | { kind: "release" };

export type SurfaceStep = {
    state: SurfaceState;
    granted: boolean;
    stops: readonly SurfacePart[];
};

const IDLE: SurfaceOwner = { kind: "idle" };

export const SURFACE_AT_REST: SurfaceState = { owner: IDLE, claim: 0 };

// Every stop, in the order they are carried out.
const STOP_ORDER: readonly SurfacePart[] = ["study", "playback", "selfPaced", "keepUp"];

const HOLDS: Record<SurfaceOwner["kind"], SurfacePart | null> = {
    idle: null,
    studying: "study",
    practising: "selfPaced",
    keepingUp: "keepUp",
    listening: "playback",
    replaying: "playback",
};

// Listen or a take is sounding.
export function isPlayback(owner: SurfaceOwner): boolean {
    return owner.kind === "listening" || owner.kind === "replaying";
}

// Something is being played. A study is not: the piece is only being read.
export function isPerforming(owner: SurfaceOwner): boolean {
    return owner.kind !== "idle" && owner.kind !== "studying";
}

export function surfaceStep(state: SurfaceState, request: SurfaceRequest): SurfaceStep {
    const { owner, claim } = state;
    const refused: SurfaceStep = { state, granted: false, stops: [] };
    // Hand the surface on: the old owner's part stops, and so does each part in `ringing`.
    // A performance that ended by itself holds nothing any more, yet its last notes may
    // still sound, and the next owner would play over them.
    const handOver = (next: SurfaceOwner, ringing: readonly SurfacePart[]): SurfaceStep => ({
        state: { owner: next, claim: claim + 1 },
        granted: true,
        stops: STOP_ORDER.filter((part) => part === HOLDS[owner.kind] || ringing.includes(part)),
    });
    switch (request.kind) {
        case "listen":
            return owner.kind === "keepingUp" || isPlayback(owner)
                ? refused
                : handOver({ kind: "listening" }, ["selfPaced"]);
        case "restartListen":
            return isPlayback(owner) ? handOver({ kind: "listening" }, ["selfPaced"]) : refused;
        case "replay":
            return handOver({ kind: "replaying", takeId: request.takeId }, ["selfPaced"]);
        case "practise":
            return handOver({ kind: request.study ? "studying" : "practising" }, [
                "playback",
                "selfPaced",
            ]);
        case "keepUp":
            return owner.kind === "keepingUp"
                ? refused
                : handOver({ kind: "keepingUp" }, ["playback", "selfPaced"]);
        case "begin":
            // The same tenure goes on, so the claim stands.
            return owner.kind === "studying" && request.claim === claim
                ? { state: { owner: { kind: "practising" }, claim }, granted: true, stops: [] }
                : refused;
        case "end":
            return request.claim === claim
                ? { state: { owner: IDLE, claim: claim + 1 }, granted: true, stops: [] }
                : refused;
        case "release":
            return handOver(IDLE, ["playback", "selfPaced"]);
    }
}
