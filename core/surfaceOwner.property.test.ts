// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
    SURFACE_AT_REST,
    type SurfaceOwner,
    type SurfacePart,
    type SurfaceRequest,
    type SurfaceState,
    surfaceStep,
} from "./surfaceOwner";

const PART: Record<SurfaceOwner["kind"], SurfacePart | null> = {
    idle: null,
    studying: "study",
    practising: "selfPaced",
    keepingUp: "keepUp",
    listening: "playback",
    replaying: "playback",
};

const ORDER: SurfacePart[] = ["study", "playback", "selfPaced", "keepUp"];

// Claims are drawn from the range a sequence can reach, so late, current and never-issued
// ones all occur.
const claim = fc.nat({ max: 20 });
const request: fc.Arbitrary<SurfaceRequest> = fc.oneof(
    fc.constant<SurfaceRequest>({ kind: "listen" }),
    fc.constant<SurfaceRequest>({ kind: "restartListen" }),
    fc.record({ kind: fc.constant("replay" as const), takeId: fc.string() }),
    fc.record({ kind: fc.constant("practise" as const), study: fc.boolean() }),
    fc.constant<SurfaceRequest>({ kind: "keepUp" }),
    fc.record({ kind: fc.constant("begin" as const), claim }),
    fc.record({ kind: fc.constant("end" as const), claim }),
    fc.constant<SurfaceRequest>({ kind: "release" }),
);
const requests = fc.array(request, { maxLength: 30 });

const walk = (
    sequence: SurfaceRequest[],
    check: (
        before: SurfaceState,
        request: SurfaceRequest,
        step: ReturnType<typeof surfaceStep>,
    ) => void,
) => {
    let state = SURFACE_AT_REST;
    for (const next of sequence) {
        const step = surfaceStep(state, next);
        check(state, next, step);
        state = step.state;
    }
};

describe("surfaceStep over any sequence of requests", () => {
    it("stops what the old owner held whenever another request takes over", () => {
        fc.assert(
            fc.property(requests, (sequence) => {
                walk(sequence, (before, next, step) => {
                    const held = PART[before.owner.kind];
                    // An owner that ended by itself has stopped already, and a study that
                    // ran out has nothing left to stop.
                    if (step.granted && held && next.kind !== "end" && next.kind !== "begin") {
                        expect(step.stops).toContain(held);
                    }
                });
            }),
        );
    });

    it("lists each stop once, in one order", () => {
        fc.assert(
            fc.property(requests, (sequence) => {
                walk(sequence, (_before, _next, step) => {
                    expect(step.stops).toEqual(ORDER.filter((part) => step.stops.includes(part)));
                });
            }),
        );
    });

    it("changes nothing for a claim that is not the standing one", () => {
        fc.assert(
            fc.property(requests, (sequence) => {
                walk(sequence, (before, next, step) => {
                    if (
                        (next.kind === "begin" || next.kind === "end") &&
                        next.claim !== before.claim
                    ) {
                        expect(step.granted).toBe(false);
                        expect(step.state).toBe(before);
                    }
                });
            }),
        );
    });

    it("never lowers the claim, and raises it for every new tenure", () => {
        fc.assert(
            fc.property(requests, (sequence) => {
                walk(sequence, (before, next, step) => {
                    const raised = step.granted && next.kind !== "begin" ? 1 : 0;
                    expect(step.state.claim).toBe(before.claim + raised);
                });
            }),
        );
    });
});
