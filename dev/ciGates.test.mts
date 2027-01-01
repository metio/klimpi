// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { gatesInWorkflow, HEAVY, rawBrowserInstalls, stranded } from "./ciGates.mjs";

it("leaves no gate of the workflow behind a skipped one it may depend on", () => {
    const { jobs, wrappers } = gatesInWorkflow();
    expect(jobs.find(({ job }) => job === "build")?.wrappers).toContain("ci-size");
    expect(new Set(jobs.flatMap((one) => one.wrappers))).toEqual(new Set(wrappers));
    expect(stranded(jobs, HEAVY)).toEqual([]);
});

it("names a light gate that follows a heavy one in the same job", () => {
    const jobs = [
        { job: "build", wrappers: ["types", "build", "size", "browser"] },
        { job: "lint", wrappers: ["lint"] },
    ];
    expect(stranded(jobs, new Set(["build", "browser"]))).toEqual([
        { job: "build", gate: "size", after: "build" },
    ]);
});

it("tells a size run with no build which command makes one", () => {
    const empty = mkdtempSync(join(tmpdir(), "klimpi-size-"));
    try {
        const run = spawnSync(process.execPath, [resolve("dev/check-bundle-size.mjs")], {
            cwd: empty,
            encoding: "utf8",
        });
        expect(run.status).toBe(1);
        expect(run.stderr).toContain("build/client/assets is missing — run ci-build first");
    } finally {
        rmSync(empty, { recursive: true, force: true });
    }
});

const RAW_INSTALL = "npx playwright install --with-deps chromium firefox";

it.each([
    ["a step of one line", `      - run: ${RAW_INSTALL}`, 1],
    ["a line of a block", `      - run: |\n          npm ci\n          ${RAW_INSTALL}`, 3],
    [
        "a command split by a backslash",
        "      - run: |\n          npx playwright \\\n            install --with-deps",
        2,
    ],
    ["the system packages alone", "      - run: npx playwright install-deps chromium", 1],
    ["a pinned version", "      - run: npx playwright@1.65.1 install chromium", 1],
])("finds a raw browser install in %s", (_, text, line) => {
    expect(rawBrowserInstalls(text).map((one) => one.line)).toEqual([line]);
});

it("reads no browser install in a comment or in the script that replaces it", () => {
    const text = [
        `      # ${RAW_INSTALL}`,
        `      - run: npm ci # not ${RAW_INSTALL}`,
        "      - run: node dev/install-browsers.mjs chromium",
    ].join("\n");
    expect(rawBrowserInstalls(text)).toEqual([]);
});

it("finds no raw browser install in the repository's workflows", () => {
    const directory = ".github/workflows";
    const files = readdirSync(directory).filter((name) => /\.ya?ml$/.test(name));
    expect(files).toContain("verify.yml");
    const found = files.flatMap((name) =>
        rawBrowserInstalls(readFileSync(join(directory, name), "utf8")).map(
            ({ line }) => `${name}:${line}`,
        ),
    );
    expect(found).toEqual([]);
});

it("takes the install script for setup and the raw install for a raw command", () => {
    const directory = mkdtempSync(join(tmpdir(), "klimpi-workflow-"));
    try {
        const path = join(directory, "verify.yml");
        const job = (name: string, command: string) =>
            `  ${name}:\n    steps:\n      - run: ${command}\n`;
        const chained = "node dev/install-browsers.mjs chromium && npm test";
        const jobs = [
            job("default", "node dev/install-browsers.mjs"),
            job("one", "node dev/install-browsers.mjs chromium"),
            job("two", "node dev/install-browsers.mjs chromium firefox"),
            job("raw", RAW_INSTALL),
            job("chained", chained),
        ];
        writeFileSync(path, `jobs:\n${jobs.join("")}`);
        expect(gatesInWorkflow(path)).toEqual({
            wrappers: [],
            jobs: [],
            raw: [
                { job: "raw", command: RAW_INSTALL },
                { job: "chained", command: chained },
            ],
        });
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});
