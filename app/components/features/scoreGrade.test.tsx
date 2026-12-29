// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router";
import { exerciseTitle } from "../../../core/exerciseGen";
import { createExerciseSource, type ExerciseMeta } from "../../stores/exerciseSource";
import { renderWithServices } from "../../testing/renderWithServices";
import { ScoreGradeLink } from "./scoreGrade";

afterEach(cleanup);

const note = (step: string) =>
    `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>2</duration></note>`;
const gentle = `<?xml version="1.0"?><score-partwise><part id="P1"><measure number="1">${note("C")}${note("D")}${note("E")}</measure></part></score-partwise>`;

describe("ScoreGradeLink", () => {
    it("shows the score's computed grade", () => {
        render(
            <MemoryRouter>
                <ScoreGradeLink id="gentle-piece" xml={gentle} />
            </MemoryRouter>,
        );
        // A gentle stepwise line sits at the bottom of the piece scale.
        expect(screen.getByText("Grade 1")).toBeTruthy();
    });

    it("is the way to that grade's shelf", () => {
        render(
            <MemoryRouter>
                <ScoreGradeLink id="gentle-piece" xml={gentle} />
            </MemoryRouter>,
        );
        expect(screen.getByRole("link").getAttribute("href")).toContain("/music/grade/1/");
    });

    it("leads a manifest scale to the shelf its manifest grade lists it on", async () => {
        const row: ExerciseMeta = {
            id: "vsNtm4k0Urfq",
            title: "B major scale",
            grade: 7,
            cost: 3.75,
            kind: "scale-arpeggio",
            config: {
                type: "major-scale",
                key: "b",
                octaves: 1,
                hands: "right",
                inversion: 0,
                interval: "single",
            },
            tempo: 90,
            beatsPerBar: 4,
        };
        const source = createExerciseSource(
            () => Promise.resolve(Response.json([row])),
            exerciseTitle,
        );
        const score = await source.resolve(row.id);
        if (score === null || score === "unavailable") {
            throw new Error("the row did not resolve");
        }
        renderWithServices(
            <MemoryRouter>
                <ScoreGradeLink id={score.id} xml={score.xml} category={score.category} />
            </MemoryRouter>,
        );
        expect(screen.getByRole("link").getAttribute("href")).toContain("/music/grade/7/");
    });
});
