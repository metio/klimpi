// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import {
    clickRuns,
    IDLE_TRANSPORT,
    transportAfter,
    type TransportEvent,
    type TransportState,
} from "./composeTransport";

type Phase = TransportState["phase"];

const PHASES: readonly Phase[] = ["idle", "counting-in", "in-time", "playing"];

// The phase each event leads to, from each phase in the order above.
const TABLE: ReadonlyArray<[TransportEvent, readonly [Phase, Phase, Phase, Phase]]> = [
    [{ type: "count-in", anchor: 7 }, ["counting-in", "counting-in", "counting-in", "counting-in"]],
    [{ type: "downbeat" }, ["idle", "in-time", "in-time", "playing"]],
    [{ type: "play" }, ["playing", "playing", "playing", "playing"]],
    [{ type: "ran-out" }, ["idle", "counting-in", "in-time", "idle"]],
    [{ type: "rewind" }, ["idle", "idle", "in-time", "idle"]],
    [{ type: "stop" }, ["idle", "idle", "idle", "idle"]],
];

const CELLS = TABLE.flatMap(([event, row]) =>
    PHASES.map((from, index) => ({ event, type: event.type, from, to: row[index] })),
);

describe("transportAfter", () => {
    it.each(CELLS)("$type while $from leads to $to", ({ event, from, to }) => {
        const before: TransportState = { phase: from, anchor: 3 };
        const after = transportAfter(before, event);
        expect(after.phase).toBe(to);
        if (from === to) {
            expect(after).toBe(before);
        }
        // Only an admitted count-in lays a new grid.
        const laid = event.type === "count-in" && from !== "counting-in";
        expect(after.anchor).toBe(laid ? 7 : 3);
    });

    it("drops the old grid when a count-in has no audio clock to lay one on", () => {
        const before: TransportState = { phase: "in-time", anchor: 3 };
        expect(transportAfter(before, { type: "count-in", anchor: null }).anchor).toBeNull();
    });

    it("starts idle with no grid", () => {
        expect(IDLE_TRANSPORT).toEqual({ phase: "idle", anchor: null });
    });
});

describe("clickRuns", () => {
    it("sounds through the count-in and on past its downbeat, and nowhere else", () => {
        expect(PHASES.filter((phase) => clickRuns({ phase, anchor: null }))).toEqual([
            "counting-in",
            "in-time",
        ]);
    });
});
