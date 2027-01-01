// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Enforces that every CI gate has a matching command, so a local
// `ci-<name>` runs exactly what CI runs. Four rules:
//   1. Every gate job in verify.yml invokes its check through a `ci-*` command,
//      never a raw command inline — so the invocation lives in one place
//      (.breto.edn), not duplicated in YAML.
//   2. Every `ci-<name>` a job calls is defined in .breto.edn.
//   3. No gate the local runner runs follows one it skips in the same job, where it
//      would measure what the skipped one never produced.
//   4. No workflow installs browsers through Playwright itself, which waits on a slow
//      mirror until the job's timeout cancels it.
// Pure source analysis over .breto.edn + the workflows (no build, no dependencies),
// run via `npm run ci:parity` and its own CI job.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
    BROWSER_INSTALL,
    gatesInWorkflow,
    HEAVY,
    rawBrowserInstalls,
    stranded,
} from "./ciGates.mjs";

const WORKFLOWS = ".github/workflows";

const project = readFileSync(".breto.edn", "utf8");

// The `ci-*` commands .breto.edn defines.
const defined = new Set(
    [...project.matchAll(/^\s*\{?"(ci-[a-z0-9-]+)"\s+\{:run/gm)].map((match) => match[1]),
);

// A command of a group .breto.edn names, such as ci-lint of @lint, is linked into the
// project's bin directory by `breto env`.
const bin = process.env.BRETO_ENV_BIN;
const linked = (name) => Boolean(bin) && existsSync(join(bin, name));

const problems = [];
const required = new Set();
const { wrappers, raw, jobs } = gatesInWorkflow();
for (const name of wrappers) {
    required.add(name);
}
for (const { job, command } of raw) {
    // The rule on browser installs names the command to use instead.
    if (rawBrowserInstalls(command).length > 0) {
        continue;
    }
    problems.push(
        `job "${job}" runs a raw command: \`${command}\` — move it into a ci-* command in .breto.edn and call that instead`,
    );
}

for (const name of HEAVY) {
    if (!defined.has(name)) {
        problems.push(
            `dev/ciGates.mjs lists \`${name}\` as heavy, but .breto.edn defines no command "${name}" — the local runner would not skip the gate it is meant to`,
        );
    }
}

for (const { job, gate, after } of stranded(jobs, HEAVY)) {
    problems.push(
        `job "${job}" runs \`${gate}\` after \`${after}\`, which the local runner skips as heavy — list \`${gate}\` in HEAVY in dev/ciGates.mjs too, or give it a job of its own`,
    );
}

for (const file of readdirSync(WORKFLOWS).filter((name) => /\.ya?ml$/.test(name))) {
    const path = join(WORKFLOWS, file);
    for (const { line, command } of rawBrowserInstalls(readFileSync(path, "utf8"))) {
        problems.push(
            `${path}:${line} installs browsers with a raw command: \`${command}\` — call \`${BROWSER_INSTALL}\` instead, followed by the browsers when it is not chromium and firefox`,
        );
    }
}

for (const name of required) {
    if (!defined.has(name) && !linked(name)) {
        problems.push(`job command \`${name}\` has no matching command in .breto.edn`);
    }
}

if (problems.length > 0) {
    console.error(`CI ↔ .breto.edn command parity failed:\n- ${problems.join("\n- ")}`);
    process.exit(1);
}

console.log(
    `CI ↔ .breto.edn parity OK: ${required.size} gate job(s) each run a ci-* command defined in .breto.edn.`,
);
