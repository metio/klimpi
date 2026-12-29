// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Every string in a source text that could hold class names, for the gates that judge
// them (check-tailwind, check-design-tokens).
//
// A scanner rather than a regex, because the classes a component switches between sit in
// strings inside a template's `${…}`, which can hold templates of their own to any depth.
//
// It reads strings, templates and comments and nothing else: a regex literal holding a
// quote, or an apostrophe in JSX text, opens a string that runs to the next quote on the
// line.

const ATTRIBUTE = /(?:className|class)\s*=\s*\{?\s*$/;

// A string an interpolation evaluates to, as opposed to one it compares or passes on:
// introduced by a conditional or logical operator, and followed by whatever ends that
// branch. The closing parenthesis of a compared group, `(x ?? "a") === y`, ends an
// operand instead.
const BRANCH_BEFORE = /(?:[?:]|&&|\|\|)\s*$/;
const BRANCH_AFTER = /^\s*(?::|\?\?|\|\||\}|\)(?!\s*[!=]==?))/;

// The index just past the comment at `at`, or `at` when none starts there.
function skipComment(src, at) {
    const close = src.startsWith("/*", at) ? "*/" : src.startsWith("//", at) ? "\n" : null;
    if (close === null) {
        return at;
    }
    const end = src.indexOf(close, at + 2);
    if (end === -1) {
        return src.length;
    }
    return close === "\n" ? end : end + close.length;
}

// The index of the quote closing the string opened at `at`, or -1 when the line ends first.
function closingQuote(src, at) {
    for (let i = at + 1; i < src.length && src[i] !== "\n"; i++) {
        if (src[i] === "\\") {
            i++;
        } else if (src[i] === src[at]) {
            return i;
        }
    }
    return -1;
}

export function literals(src) {
    const inAttribute = (at) => ATTRIBUTE.test(src.slice(Math.max(0, at - 200), at));
    const isBranch = (at, end) =>
        BRANCH_BEFORE.test(src.slice(Math.max(0, at - 200), at)) &&
        BRANCH_AFTER.test(src.slice(end, end + 200));

    // Reads the template opened at `at`. Null when it never closes, which means the
    // backtick was not one.
    function template(at, inStrict) {
        const chunks = [];
        let start = at + 1;
        let joinsBefore = false;
        let i = start;
        const chunk = (joinsAfter) => {
            const text = src.slice(start, i);
            chunks.push({ text, offset: start, joinsBefore, joinsAfter });
        };
        // Whether the whole template is a class list depends on what follows it, so its
        // interpolations are read once its end is known.
        const bodies = [];
        while (i < src.length && src[i] !== "`") {
            if (src[i] === "\\") {
                i += 2;
            } else if (src.startsWith("${", i)) {
                chunk(true);
                const body = code(i + 2, true, false);
                if (body === null) {
                    return null;
                }
                bodies.push(i + 2);
                i = body.end + 1;
                start = i;
                joinsBefore = true;
            } else {
                i++;
            }
        }
        if (i >= src.length) {
            return null;
        }
        chunk(false);
        const end = i + 1;
        const strict = inAttribute(at) || (inStrict && isBranch(at, end));
        const nested = bodies.flatMap((body) => code(body, true, strict).found);
        return { found: [...chunks.map((one) => ({ ...one, strict })), ...nested], end };
    }

    // Reads code from `at`: to the brace closing an interpolation, or to the end of the
    // source. Null when an interpolation never closes.
    function code(at, interpolation, inStrict) {
        const found = [];
        let depth = 0;
        let i = at;
        while (i < src.length) {
            const char = src[i];
            const past = skipComment(src, i);
            if (past > i) {
                i = past;
            } else if (char === '"' || char === "'") {
                const close = closingQuote(src, i);
                if (close === -1) {
                    i++;
                    continue;
                }
                found.push({
                    text: src.slice(i + 1, close),
                    offset: i + 1,
                    strict: inAttribute(i) || (inStrict && isBranch(i, close + 1)),
                    joinsBefore: false,
                    joinsAfter: false,
                });
                i = close + 1;
            } else if (char === "`") {
                const read = template(i, inStrict);
                if (read === null) {
                    if (interpolation) {
                        return null;
                    }
                    i++;
                    continue;
                }
                found.push(...read.found);
                i = read.end;
            } else {
                if (interpolation && char === "}" && depth === 0) {
                    return { found, end: i };
                }
                depth += char === "{" ? 1 : char === "}" ? -1 : 0;
                i++;
            }
        }
        return interpolation ? null : { found, end: i };
    }

    return code(0, false, false).found.sort((a, b) => a.offset - b.offset);
}
