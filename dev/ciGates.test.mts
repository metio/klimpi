// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { gatesInWorkflow, HEAVY, stranded } from "./ciGates.mjs";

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
