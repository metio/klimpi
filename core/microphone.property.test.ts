// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { calibrationHolds, MIC_OFF, type MicEvent, type MicState, stepMic } from "./microphone";

// Events as they can really arrive: an answer names the newest request or one before it,
// so each is drawn as how far back it reaches and resolved against the state it meets.
type Draft = (attempt: number) => MicEvent;
const back = fc.constantFrom(0, 0, 0, 1, 2);
const draft: fc.Arbitrary<Draft> = fc.oneof(
    fc
        .constantFrom<MicEvent>(
            { kind: "listen-requested" },
            { kind: "stop-requested" },
            { kind: "calibration-requested" },
            { kind: "calibration-left" },
            { kind: "released" },
        )
        .map((event) => () => event),
    fc.tuple(back, fc.constantFrom("listening", "listening", "denied", "error", "idle")).map(
        ([age, result]): Draft =>
            (attempt) => ({
                kind: "settled",
                attempt: attempt - age,
                result,
            }),
    ),
    back.map(
        (age): Draft =>
            (attempt) => ({ kind: "ended", attempt: attempt - age }),
    ),
);

// Every transition of a random history, handed to `check` one at a time.
const everyStep = (
    check: (from: MicState, event: MicEvent, step: ReturnType<typeof stepMic>) => void,
) =>
    fc.assert(
        fc.property(fc.array(draft, { maxLength: 40 }), (drafts) => {
            let state = MIC_OFF;
            for (const make of drafts) {
                const event = make(state.attempt);
                const step = stepMic(state, event);
                check(state, event, step);
                state = step.state;
            }
        }),
    );

describe("stepMic over any history", () => {
    it("counts an attempt exactly when it asks for the device", () => {
        everyStep((from, _event, { state, effect }) => {
            const asks = effect === "open-live" || effect === "open-calibration";
            expect(state.attempt).toBe(from.attempt + (asks ? 1 : 0));
        });
    });

    it("ignores every answer to an older request", () => {
        everyStep((from, event, { state, effect }) => {
            if ("attempt" in event && event.attempt !== from.attempt) {
                expect(state).toBe(from);
                expect(effect).toBe("none");
            }
        });
    });

    it("never lets a stop reach a microphone calibration holds", () => {
        everyStep((from, event, { state, effect }) => {
            if (event.kind === "stop-requested" && calibrationHolds(from)) {
                expect(state).toBe(from);
                expect(effect).toBe("none");
            }
        });
    });

    it("leaves calibration holding nothing once it has let go", () => {
        everyStep((_from, event, { state }) => {
            if (event.kind === "calibration-left") {
                expect(calibrationHolds(state)).toBe(false);
            }
        });
    });

    // What keeps a run from taking the wizard's microphone for a player being listened to.
    it("is live only after live listening asked for it", () => {
        everyStep((from, _event, { state }) => {
            if (state.kind === "live" && from.kind !== "live") {
                expect(from).toMatchObject({ kind: "starting", by: "live" });
            }
        });
    });
});
