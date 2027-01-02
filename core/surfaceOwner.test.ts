// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import {
    isPerforming,
    isPlayback,
    SURFACE_AT_REST,
    type SurfaceOwner,
    type SurfacePart,
    type SurfaceRequest,
    surfaceStep,
} from "./surfaceOwner";

const CLAIM = 7;

const OWNERS: Record<SurfaceOwner["kind"], SurfaceOwner> = {
    idle: { kind: "idle" },
    studying: { kind: "studying" },
    practising: { kind: "practising" },
    keepingUp: { kind: "keepingUp" },
    listening: { kind: "listening" },
    replaying: { kind: "replaying", takeId: "old" },
};

// What each owner's request leads to: null when refused, otherwise the parts stopped.
type Row = {
    name: string;
    request: SurfaceRequest;
    becomes: SurfaceOwner;
    // The claim a granted request leaves behind.
    claim: number;
    stops: Record<SurfaceOwner["kind"], readonly SurfacePart[] | null>;
};

const TABLE: Row[] = [
    {
        name: "listen",
        request: { kind: "listen" },
        becomes: { kind: "listening" },
        claim: CLAIM + 1,
        stops: {
            idle: ["selfPaced"],
            studying: ["study", "selfPaced"],
            practising: ["selfPaced"],
            keepingUp: null,
            listening: null,
            replaying: null,
        },
    },
    {
        name: "restartListen",
        request: { kind: "restartListen" },
        becomes: { kind: "listening" },
        claim: CLAIM + 1,
        stops: {
            idle: null,
            studying: null,
            practising: null,
            keepingUp: null,
            listening: ["playback", "selfPaced"],
            replaying: ["playback", "selfPaced"],
        },
    },
    {
        name: "replay",
        request: { kind: "replay", takeId: "new" },
        becomes: { kind: "replaying", takeId: "new" },
        claim: CLAIM + 1,
        stops: {
            idle: ["selfPaced"],
            studying: ["study", "selfPaced"],
            practising: ["selfPaced"],
            keepingUp: ["selfPaced", "keepUp"],
            listening: ["playback", "selfPaced"],
            replaying: ["playback", "selfPaced"],
        },
    },
    ...[true, false].map(
        (study): Row => ({
            name: study ? "practise after a study" : "practise",
            request: { kind: "practise", study },
            becomes: { kind: study ? "studying" : "practising" },
            claim: CLAIM + 1,
            stops: {
                idle: ["playback", "selfPaced"],
                studying: ["study", "playback", "selfPaced"],
                practising: ["playback", "selfPaced"],
                keepingUp: ["playback", "selfPaced", "keepUp"],
                listening: ["playback", "selfPaced"],
                replaying: ["playback", "selfPaced"],
            },
        }),
    ),
    {
        name: "keepUp",
        request: { kind: "keepUp" },
        becomes: { kind: "keepingUp" },
        claim: CLAIM + 1,
        stops: {
            idle: ["playback", "selfPaced"],
            studying: ["study", "playback", "selfPaced"],
            practising: ["playback", "selfPaced"],
            keepingUp: null,
            listening: ["playback", "selfPaced"],
            replaying: ["playback", "selfPaced"],
        },
    },
    {
        name: "begin",
        request: { kind: "begin", claim: CLAIM },
        becomes: { kind: "practising" },
        claim: CLAIM,
        stops: {
            idle: null,
            studying: [],
            practising: null,
            keepingUp: null,
            listening: null,
            replaying: null,
        },
    },
    {
        name: "begin under an old claim",
        request: { kind: "begin", claim: CLAIM - 1 },
        becomes: { kind: "practising" },
        claim: CLAIM,
        stops: {
            idle: null,
            studying: null,
            practising: null,
            keepingUp: null,
            listening: null,
            replaying: null,
        },
    },
    {
        name: "end",
        request: { kind: "end", claim: CLAIM },
        becomes: { kind: "idle" },
        claim: CLAIM + 1,
        stops: {
            idle: [],
            studying: [],
            practising: [],
            keepingUp: [],
            listening: [],
            replaying: [],
        },
    },
    {
        name: "end under an old claim",
        request: { kind: "end", claim: CLAIM - 1 },
        becomes: { kind: "idle" },
        claim: CLAIM,
        stops: {
            idle: null,
            studying: null,
            practising: null,
            keepingUp: null,
            listening: null,
            replaying: null,
        },
    },
    {
        name: "release",
        request: { kind: "release" },
        becomes: { kind: "idle" },
        claim: CLAIM + 1,
        stops: {
            idle: ["playback", "selfPaced"],
            studying: ["study", "playback", "selfPaced"],
            practising: ["playback", "selfPaced"],
            keepingUp: ["playback", "selfPaced", "keepUp"],
            listening: ["playback", "selfPaced"],
            replaying: ["playback", "selfPaced"],
        },
    },
];

describe("surfaceStep", () => {
    for (const row of TABLE) {
        describe(row.name, () => {
            for (const owner of Object.values(OWNERS)) {
                const stops = row.stops[owner.kind];
                it(`${stops ? "is granted" : "is refused"} while ${owner.kind}`, () => {
                    const state = { owner, claim: CLAIM };
                    const step = surfaceStep(state, row.request);
                    if (stops === null) {
                        expect(step).toEqual({ state, granted: false, stops: [] });
                        expect(step.state).toBe(state);
                    } else {
                        expect(step).toEqual({
                            state: { owner: row.becomes, claim: row.claim },
                            granted: true,
                            stops,
                        });
                    }
                });
            }
        });
    }

    it("starts at rest", () => {
        expect(SURFACE_AT_REST.owner).toEqual({ kind: "idle" });
    });
});

describe("what an owner is doing", () => {
    it("counts Listen and a replay as playback", () => {
        const kinds = Object.values(OWNERS).filter(isPlayback);
        expect(kinds.map((owner) => owner.kind)).toEqual(["listening", "replaying"]);
    });

    it("counts everything but rest and the study as performing", () => {
        const kinds = Object.values(OWNERS).filter(isPerforming);
        expect(kinds.map((owner) => owner.kind)).toEqual([
            "practising",
            "keepingUp",
            "listening",
            "replaying",
        ]);
    });
});
