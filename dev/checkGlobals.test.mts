// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";

const trees: string[] = [];

afterEach(() => {
    for (const tree of trees.splice(0)) {
        rmSync(tree, { recursive: true, force: true });
    }
});

// What the gate prints about a scratch tree. Its exit code says nothing here: every
// allowlisted path is missing from the tree, which fails the run on its own.
function complaintsAbout(files: Record<string, string>): string {
    const tree = mkdtempSync(join(tmpdir(), "klimpi-globals-"));
    trees.push(tree);
    for (const dir of ["app", "core"]) {
        mkdirSync(join(tree, dir));
    }
    for (const [path, source] of Object.entries(files)) {
        mkdirSync(dirname(join(tree, path)), { recursive: true });
        writeFileSync(join(tree, path), source);
    }
    const run = spawnSync(process.execPath, [resolve("dev/check-globals.mjs")], {
        cwd: tree,
        encoding: "utf8",
    });
    expect(run.stderr).toContain("Confined-global violations:");
    return run.stderr;
}

const CORE = 'export const load = () => fetch("/songs/manifest.json");\n';
const FEATURE = 'export const X = () => <button onClick={() => fetch("/a")} />;\n';

it("rejects a fetch in core and in a component", () => {
    const said = complaintsAbout({
        "core/x.ts": CORE,
        "app/components/features/x.tsx": FEATURE,
    });
    expect(said).toContain("core/x.ts references `fetch` directly");
    expect(said).toContain("app/components/features/x.tsx references `fetch` directly");
});

it("leaves tests free to fetch", () => {
    const said = complaintsAbout({
        "core/x.test.ts": CORE,
        "app/components/features/x.test.tsx": FEATURE,
    });
    expect(said).not.toContain("references `fetch`");
});
