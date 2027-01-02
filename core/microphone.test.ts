// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import {
    calibrationHolds,
    MIC_OFF,
    type MicEffect,
    type MicEvent,
    type MicState,
    stepMic,
} from "./microphone";

// Every state there is, each on its third attempt, so an event of attempt 2 is a stale one.
const S = {
    unsupported: { kind: "unsupported", attempt: 3 },
    off: { kind: "off", attempt: 3 },
    startingLive: { kind: "starting", by: "live", attempt: 3 },
    startingFromOff: { kind: "starting", by: "calibration", before: "off", attempt: 3 },
    startingFromLive: { kind: "starting", by: "calibration", before: "live", attempt: 3 },
    live: { kind: "live", attempt: 3 },
    calibratingFromOff: { kind: "calibrating", before: "off", attempt: 3 },
    calibratingFromLive: { kind: "calibrating", before: "live", attempt: 3 },
    failedLive: { kind: "failed", by: "live", reason: "denied", attempt: 3 },
    failedFromOff: {
        kind: "failed",
        by: "calibration",
        before: "off",
        reason: "denied",
        attempt: 3,
    },
    failedFromLive: {
        kind: "failed",
        by: "calibration",
        before: "live",
        reason: "ended",
        attempt: 3,
    },
} satisfies Record<string, MicState>;
type Name = keyof typeof S;
const NAMES = Object.keys(S) as Name[];

const next = <T extends MicState>(state: T): T => ({ ...state, attempt: 4 });

// The transitions of one event. A state left out ignores it.
type Row = { event: MicEvent; moves: Partial<Record<Name, [MicState, MicEffect]>> };

const toCalibration = (state: MicState): [MicState, MicEffect] => [next(state), "open-calibration"];
const openLive: [MicState, MicEffect] = [next(S.startingLive), "open-live"];
const closed: [MicState, MicEffect] = [S.off, "close"];
const quietly = (state: MicState): [MicState, MicEffect] => [state, "none"];
const failed = (
    name: "failedLive" | "failedFromOff" | "failedFromLive",
    reason: "denied" | "error" | "ended",
) => quietly({ ...S[name], reason });
const refused = (reason: "denied" | "error"): Row["moves"] => ({
    startingLive: failed("failedLive", reason),
    startingFromOff: failed("failedFromOff", reason),
    startingFromLive: failed("failedFromLive", reason),
});

const TABLE: Row[] = [
    {
        event: { kind: "unsupported" },
        moves: Object.fromEntries(
            NAMES.filter((name) => name !== "unsupported").map((name) => [
                name,
                quietly(S.unsupported),
            ]),
        ),
    },
    {
        event: { kind: "listen-requested" },
        moves: {
            off: openLive,
            failedLive: openLive,
            failedFromOff: openLive,
            failedFromLive: openLive,
        },
    },
    { event: { kind: "stop-requested" }, moves: { startingLive: closed, live: closed } },
    {
        event: { kind: "calibration-requested" },
        moves: {
            off: toCalibration(S.startingFromOff),
            failedLive: toCalibration(S.startingFromOff),
            startingLive: toCalibration(S.startingFromLive),
            live: toCalibration(S.startingFromLive),
            startingFromOff: toCalibration(S.startingFromOff),
            calibratingFromOff: toCalibration(S.startingFromOff),
            failedFromOff: toCalibration(S.startingFromOff),
            startingFromLive: toCalibration(S.startingFromLive),
            calibratingFromLive: toCalibration(S.startingFromLive),
            failedFromLive: toCalibration(S.startingFromLive),
        },
    },
    {
        event: { kind: "calibration-left" },
        moves: {
            startingFromLive: openLive,
            calibratingFromLive: openLive,
            failedFromLive: openLive,
            startingFromOff: closed,
            calibratingFromOff: closed,
            failedFromOff: closed,
        },
    },
    {
        event: { kind: "settled", attempt: 3, result: "listening" },
        moves: {
            startingLive: quietly(S.live),
            startingFromOff: quietly(S.calibratingFromOff),
            startingFromLive: quietly(S.calibratingFromLive),
        },
    },
    { event: { kind: "settled", attempt: 3, result: "denied" }, moves: refused("denied") },
    { event: { kind: "settled", attempt: 3, result: "error" }, moves: refused("error") },
    {
        event: { kind: "settled", attempt: 3, result: "idle" },
        moves: { ...refused("error"), startingLive: quietly(S.off) },
    },
    {
        event: { kind: "ended", attempt: 3 },
        moves: {
            startingLive: failed("failedLive", "ended"),
            live: failed("failedLive", "ended"),
            startingFromOff: failed("failedFromOff", "ended"),
            calibratingFromOff: failed("failedFromOff", "ended"),
            startingFromLive: failed("failedFromLive", "ended"),
            calibratingFromLive: failed("failedFromLive", "ended"),
        },
    },
    // Answers to a request a newer one overtook.
    { event: { kind: "settled", attempt: 2, result: "listening" }, moves: {} },
    { event: { kind: "settled", attempt: 2, result: "denied" }, moves: {} },
    { event: { kind: "settled", attempt: 2, result: "error" }, moves: {} },
    { event: { kind: "settled", attempt: 2, result: "idle" }, moves: {} },
    { event: { kind: "ended", attempt: 2 }, moves: {} },
    {
        event: { kind: "released" },
        moves: Object.fromEntries(
            NAMES.filter((name) => name !== "unsupported").map((name) => [name, closed]),
        ),
    },
];

describe("stepMic", () => {
    for (const { event, moves } of TABLE) {
        describe(JSON.stringify(event), () => {
            it.each(NAMES)("from %s", (name) => {
                const step = stepMic(S[name], event);
                const move = moves[name];
                if (move) {
                    expect(step).toEqual({ state: move[0], effect: move[1] });
                } else {
                    expect(step.state).toBe(S[name]);
                    expect(step.effect).toBe("none");
                }
            });
        });
    }

    it("starts out switched off", () => {
        expect(MIC_OFF).toEqual({ kind: "off", attempt: 0 });
    });
});

describe("calibrationHolds", () => {
    it("is true while calibration is asking, measuring or showing why it can't", () => {
        expect(NAMES.filter((name) => calibrationHolds(S[name]))).toEqual([
            "startingFromOff",
            "startingFromLive",
            "calibratingFromOff",
            "calibratingFromLive",
            "failedFromOff",
            "failedFromLive",
        ]);
    });
});
