// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";

const LEAF = "export const leaf = 1;\n";
const importing = (path: string) => `import { leaf } from "${path}";\nexport const used = leaf;\n`;
const READING = 'import { readFileSync } from "node:fs";\nexport const read = readFileSync;\n';

const FILES: Record<string, string> = {
    "tsconfig.json": JSON.stringify({
        compilerOptions: {
            module: "esnext",
            moduleResolution: "bundler",
            jsx: "react-jsx",
            allowImportingTsExtensions: true,
            noEmit: true,
        },
    }),
    "app/components/features/leaf.tsx": LEAF,
    "app/routes/leaf.tsx": LEAF,
    "dev/leaf.ts": LEAF,
    "worker/src/leaf.ts": LEAF,
    "app/components/ui/toFeature.tsx": importing("../features/leaf"),
    "app/components/features/toRoute.tsx": importing("../../routes/leaf"),
    "app/hooks/toFeature.ts": importing("../components/features/leaf"),
    "app/hooks/toRoute.ts": importing("../routes/leaf"),
    "core/toBuiltin.ts": READING,
    "core/toDev.ts": importing("../dev/leaf"),
    "core/toWorker.ts": importing("../worker/src/leaf"),
    "core/exempt.test.ts": READING,
};

let tree: string;

beforeAll(() => {
    tree = realpathSync(mkdtempSync(join(tmpdir(), "klimpi-layers-")));
    for (const [path, source] of Object.entries(FILES)) {
        mkdirSync(dirname(join(tree, path)), { recursive: true });
        writeFileSync(join(tree, path), source);
    }
});

afterAll(() => {
    rmSync(tree, { recursive: true, force: true });
});

type Violation = { rule: { name: string; severity: string }; from: string; to: string };

// The timeout covers dependency-cruiser loading a TypeScript compiler.
it("reports every edge that points up or out of its layer, and no test's", () => {
    const run = spawnSync(
        resolve("node_modules/.bin/depcruise"),
        ["core", "app", "--config", resolve(".dependency-cruiser.cjs"), "--output-type", "json"],
        { cwd: tree, encoding: "utf8" },
    );
    const { violations } = JSON.parse(run.stdout).summary as { violations: Violation[] };
    const errors = violations
        .filter(({ rule }) => rule.severity === "error")
        .map(({ rule, from, to }) => `${rule.name}: ${from} → ${to}`);
    expect(errors.sort()).toEqual([
        "core-reads-no-node-builtins: core/toBuiltin.ts → fs",
        "core-stays-pure: core/toDev.ts → dev/leaf.ts",
        "core-stays-pure: core/toWorker.ts → worker/src/leaf.ts",
        "features-point-down: app/components/features/toRoute.tsx → app/routes/leaf.tsx",
        "hooks-point-down: app/hooks/toFeature.ts → app/components/features/leaf.tsx",
        "hooks-point-down: app/hooks/toRoute.ts → app/routes/leaf.tsx",
        "ui-is-pure: app/components/ui/toFeature.tsx → app/components/features/leaf.tsx",
    ]);
}, 30_000);
