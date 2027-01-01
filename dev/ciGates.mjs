// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Which ci-* wrappers the workflow actually runs, read out of the workflow.
//
// One reader, used by the parity check and by the local runner, so the two can never
// disagree about what CI is. A hand-kept list of gates is the thing this exists to stop:
// picking gates by which ones look related to a change is how a push goes red on the one
// that was not picked, and picking them by memory is worse.

import { readFileSync } from "node:fs";

// The one way a workflow installs browsers; a step may name the browsers it needs after it.
export const BROWSER_INSTALL = "node dev/install-browsers.mjs";

// Steps that set a job up rather than gate it.
export const SETUP_COMMANDS = new Set(["npm ci", BROWSER_INSTALL]);

// Only plain names may follow the browser install, so a gate chained to it stays a raw command.
function isSetup(command) {
    const names = command.startsWith(`${BROWSER_INSTALL} `)
        ? command.slice(BROWSER_INSTALL.length)
        : "";
    return SETUP_COMMANDS.has(command) || /^(\s+[a-z][a-z-]*)+$/.test(names);
}

// The lines of a workflow that install browsers or their system packages through Playwright
// itself, which has no limit and no second mirror. Every line counts, so one inside a
// `run: |` block is found too; a command split by backslashes is one line, named by the
// number of its first.
export function rawBrowserInstalls(text) {
    const found = [];
    let command = "";
    let start = 0;
    for (const [index, line] of text.split("\n").entries()) {
        if (command === "") {
            start = index + 1;
        }
        const code = line.replace(/(^|\s)#.*$/, "").trim();
        if (code.endsWith("\\")) {
            command += `${code.slice(0, -1).trim()} `;
            continue;
        }
        command += code;
        if (/\bplaywright(@\S+)?\s+install(-deps)?(?![\w-])/.test(command)) {
            found.push({ line: start, command });
        }
        command = "";
    }
    return found;
}

// Every ci-* wrapper named by a step, the same wrappers job by job in workflow order, and
// every raw command that should have been one.
export function gatesInWorkflow(path = ".github/workflows/verify.yml") {
    const workflow = readFileSync(path, "utf8");
    const wrappers = [];
    const raw = [];
    const jobs = [];
    let job = null;
    for (const line of workflow.split("\n")) {
        const header = line.match(/^ {2}([A-Za-z0-9_-]+):\s*$/);
        if (header) {
            job = header[1];
            continue;
        }
        // A comment may quote an invocation as prose without being a step.
        if (line.trim().startsWith("#")) {
            continue;
        }
        const invocation = line.match(/^\s*(?:- )?run: (?!\|)(.+?)\s*$/);
        if (!invocation) {
            continue;
        }
        const command = invocation[1].trim();
        if (isSetup(command)) {
            continue;
        }
        const wrapper = command.match(/^(ci-[a-z0-9-]+)\b/);
        if (wrapper) {
            if (!wrappers.includes(wrapper[1])) {
                wrappers.push(wrapper[1]);
            }
            if (jobs.at(-1)?.job !== job) {
                jobs.push({ job, wrappers: [] });
            }
            jobs.at(-1).wrappers.push(wrapper[1]);
        } else {
            raw.push({ job, command });
        }
    }
    return { wrappers, raw, jobs };
}

// The gates the local runner would run after skipping a heavy one before them in the same
// job. Steps share a job because a later one reads what an earlier one left behind, so such
// a gate measures a stale result or none.
export function stranded(jobs, heavy) {
    return jobs.flatMap(({ job, wrappers }) =>
        wrappers.flatMap((gate, index) => {
            const after = wrappers.slice(0, index).findLast((name) => heavy.has(name));
            return after === undefined || heavy.has(gate) ? [] : [{ job, gate, after }];
        }),
    );
}

// The gates that need a built site, a browser fleet, or an instrumented run of the whole
// tree. Named rather than guessed, and NAMED IN THE OUTPUT when skipped: a runner that
// quietly leaves five gates out reads as "everything passed" when it is not.
// The wrappers `npm run ci:local` leaves to CI or to a deliberate `--all`:
// each builds the site, drives a browser over it, or measures the build another one made.
// ci-size is the last kind: quick in itself, but with ci-build skipped it would weigh
// whatever build happens to be on disk. Named as .breto.edn defines them, and
// the parity gate checks that every name here is one .breto.edn defines — a heavy gate
// listed under a name it never had would run loose on the first job that added it.
export const HEAVY = new Set([
    "ci-a11y-dark",
    "ci-a11y-light",
    "ci-build",
    "ci-coverage",
    "ci-hydration",
    "ci-lighthouse",
    "ci-size",
    "ci-stories",
    "ci-widths",
    "ci-test-browser",
]);
