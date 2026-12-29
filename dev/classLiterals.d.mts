// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Types for dev/classLiterals.mjs, which stays plain JavaScript so the class-name gates
// run with Node alone.

export type Literal = {
    // A quoted string's body, or one static chunk of a template literal.
    text: string;
    // Where that text starts in the source.
    offset: number;
    // Judged as a class list outright, rather than only when it looks like one.
    strict: boolean;
    // Template chunks whose edge token an interpolation completes.
    joinsBefore: boolean;
    joinsAfter: boolean;
};

export function literals(src: string): Literal[];
