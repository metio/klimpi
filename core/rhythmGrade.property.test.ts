// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CLAIM_MS, gradeRhythm } from "./rhythmGrade";

// A written rhythm is strictly ascending and taps arrive in the order they were made, so
// the laws are stated over exactly those inputs: onsets built from positive gaps, taps an
// ascending list that may be empty or longer than the rhythm.

const arbOnsets = fc
    .array(fc.integer({ min: 1, max: 600 }), { minLength: 1, maxLength: 8 })
    .map((gaps) => {
        const onsets = [0];
        for (const gap of gaps.slice(1)) {
            onsets.push((onsets.at(-1) as number) + gap);
        }
        return onsets;
    });
const arbTaps = fc
    .array(fc.integer({ min: -400, max: 5000 }), { maxLength: 9 })
    .map((taps) => [...taps].sort((one, other) => one - other));

// How many taps the nearest-first pass counts, written out independently of the module,
// so the time-order crediting can be shown to change which note a tap credits and never
// how many taps count.
const greedyCount = (expected: readonly number[], taps: readonly number[]) => {
    const pairs: { note: number; tap: number; distance: number }[] = [];
    expected.forEach((target, note) => {
        taps.forEach((at, tap) => {
            const distance = Math.abs(at - target);
            if (distance <= CLAIM_MS) {
                pairs.push({ note, tap, distance });
            }
        });
    });
    pairs.sort((one, other) => one.distance - other.distance || one.note - other.note);
    const notes = new Set<number>();
    const used = new Set<number>();
    for (const pair of pairs) {
        if (!notes.has(pair.note) && !used.has(pair.tap)) {
            notes.add(pair.note);
            used.add(pair.tap);
        }
    }
    return notes.size;
};

describe("grading a tapped rhythm, over any rhythm and any taps", () => {
    it("credits taps to notes in the order they were played", () => {
        fc.assert(
            fc.property(arbOnsets, arbTaps, (expected, taps) => {
                const times = gradeRhythm(expected, taps)
                    .hits.map((hit, note) =>
                        hit === null ? null : (expected[note] as number) + hit.deltaMs,
                    )
                    .filter((at): at is number => at !== null);
                for (let index = 1; index < times.length; index++) {
                    expect(times[index]).toBeGreaterThanOrEqual(times[index - 1] as number);
                }
            }),
        );
    });

    it("credits no tap to a note it lies out of reach of", () => {
        fc.assert(
            fc.property(arbOnsets, arbTaps, (expected, taps) => {
                for (const hit of gradeRhythm(expected, taps).hits) {
                    if (hit !== null) {
                        expect(Math.abs(hit.deltaMs)).toBeLessThanOrEqual(CLAIM_MS);
                    }
                }
            }),
        );
    });

    it("accounts for every note and every tap exactly once", () => {
        fc.assert(
            fc.property(arbOnsets, arbTaps, (expected, taps) => {
                const verdict = gradeRhythm(expected, taps);
                const landed = verdict.hits.filter((hit) => hit !== null).length;
                expect(verdict.missed + landed).toBe(verdict.total);
                expect(landed + verdict.extra).toBe(taps.length);
            }),
        );
    });

    it("counts as many taps as the nearest-first pass does", () => {
        fc.assert(
            fc.property(arbOnsets, arbTaps, (expected, taps) => {
                const verdict = gradeRhythm(expected, taps);
                const count = greedyCount(expected, taps);
                expect(verdict.hits.filter((hit) => hit !== null)).toHaveLength(count);
                expect(verdict.extra).toBe(taps.length - count);
            }),
        );
    });
});
