// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// biome-ignore-all lint/suspicious/noTemplateCurlyInString: the fixtures are source text holding templates

import { describe, expect, it } from "vitest";
import { type Literal, literals } from "./classLiterals.mjs";

function find(src: string, text: string): Literal {
    const hit = literals(src).find((one) => one.text === text);
    if (!hit) {
        throw new Error(`no literal ${JSON.stringify(text)} in ${src}`);
    }
    return hit;
}

describe("literals", () => {
    it("judges the branches of a conditional class as class lists", () => {
        const src = '<p className={`tabular-nums ${current ? "text-gray-500" : "max-w-xxl"}`} />';
        for (const text of ["tabular-nums ", "text-gray-500", "max-w-xxl"]) {
            const hit = find(src, text);
            expect(hit.strict).toBe(true);
            expect(src.slice(hit.offset, hit.offset + text.length)).toBe(text);
        }
    });

    it("judges the string behind &&, || and ??", () => {
        expect(find('<p className={`a ${on && "b"}`} />', "b").strict).toBe(true);
        expect(find('<p className={`a ${on || "b"}`} />', "b").strict).toBe(true);
        expect(find('<p className={`a ${on ?? "b"}`} />', "b").strict).toBe(true);
    });

    it("reaches a template nested in a template", () => {
        const src = '<p className={`a ${x ? `b ${y ? `c ${z ? "deep" : ""}` : ""}` : ""}`} />';
        expect(find(src, "b ").strict).toBe(true);
        expect(find(src, "deep").strict).toBe(true);
    });

    it("does not take a compared value for a class", () => {
        const fallback =
            '<p className={`${BTN} ${(config.stack ?? "triad") === stack ? ON : "off"}`} />';
        expect(find(fallback, "triad").strict).toBe(false);
        expect(find(fallback, "off").strict).toBe(true);
        const grouped = '<p className={`a ${(on ? "b" : "c")}`} />';
        expect(find(grouped, "c").strict).toBe(true);
        const operand = '<p className={`a ${status === "done" ? "b" : "c"}`} />';
        expect(find(operand, "done").strict).toBe(false);
        expect(find(operand, "b").strict).toBe(true);
    });

    it("marks the chunk edges an interpolation completes", () => {
        const [before, after] = literals("<p className={`w-${size} flex`} />");
        expect(before).toMatchObject({ text: "w-", joinsBefore: false, joinsAfter: true });
        expect(after).toMatchObject({ text: " flex", joinsBefore: true, joinsAfter: false });
    });

    it("leaves strings outside a class attribute loose", () => {
        const src = 'const label = `size ${on ? "big" : "small"}`;';
        expect(literals(src).map(({ text, strict }) => [text, strict])).toEqual([
            ["size ", false],
            ["big", false],
            ["small", false],
            ["", false],
        ]);
    });

    it("skips comments, and only real ones", () => {
        const src = 'const a = "https://x"; // "no"\n/* "nor" */ const b = "yes";';
        expect(literals(src).map(({ text }) => text)).toEqual(["https://x", "yes"]);
    });

    it("ends an interpolation at its own brace", () => {
        const src = 'const a = `x ${f({ k: "}" /* } */ })} y`; const b = "after";';
        expect(literals(src).map(({ text }) => text)).toEqual(["x ", "}", " y", "after"]);
    });

    it("carries on after a quote or backtick that never closes", () => {
        const src = "don't\nconst a = 'next';\n` ${ 'last'";
        expect(literals(src).map(({ text }) => text)).toEqual(["next", "last"]);
    });
});
