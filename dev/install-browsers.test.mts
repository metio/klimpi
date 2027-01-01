// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
    installBrowsers,
    LIMITS,
    mirrorList,
    mirrorsIn,
    missingPackages,
    type Run,
} from "./install-browsers.mjs";

const FIRST = "http://first.example/ubuntu/";
const SECOND = "https://second.example/ubuntu/";
const THIRD = "https://third.example/ubuntu/";
const MIRRORS = `${FIRST}\tpriority:1\n${SECOND}\tpriority:2\n${THIRD}\tpriority:3\n`;
const MISSING = "Missing system dependencies (2):\n  libone\n  libtwo:amd64\n";

const UPDATE = "apt-get update";
const DOWNLOAD = "apt-get install -y --no-install-recommends --download-only libone libtwo:amd64";
const UNPACK = "sudo apt-get install -y --no-install-recommends --no-download libone libtwo:amd64";
const DRY_RUN = "npx playwright install-deps --dry-run chromium firefox";
const FETCH_BROWSERS = "npx playwright install chromium firefox";

// How one call of a command goes: its exit code, its output, and how long it takes. A
// command behind `timeout` that takes longer than its limit ends there with 124.
type Outcome = { code?: number; output?: string; takes?: number };

// A machine that answers each command from a script. The outcomes of a command are used up
// call by call, and the last one repeats.
function machine(script: Record<string, Outcome[]> = {}) {
    const outcomes: Record<string, Outcome[]> = {
        "cat /etc/apt/apt-mirrors.txt": [{ output: MIRRORS }],
        [DRY_RUN]: [{ code: 1, output: MISSING }, {}],
        [FETCH_BROWSERS]: [{ output: "chromium downloaded\n" }],
        [UPDATE]: [{ takes: 5 }],
        [DOWNLOAD]: [{ takes: 20 }],
        ...script,
    };
    const calls: string[] = [];
    const written: string[] = [];
    const lines: string[] = [];
    let clock = 1000;
    const run: Run = async (command, args, options = {}) => {
        const line = [command, ...args].join(" ");
        calls.push(line);
        if (options.input !== undefined) {
            written.push(options.input);
        }
        const limited = line.match(/^(?:sudo )?timeout --kill-after=10 (\d+) (.+)$/);
        const queue = outcomes[limited?.[2] ?? line] ?? [{}];
        const outcome = queue.length > 1 ? queue.shift() : queue[0];
        const { code = 0, output = "", takes = 0 } = outcome ?? {};
        const limit = limited ? Number(limited[1]) : Number.POSITIVE_INFINITY;
        clock += Math.min(takes, limit);
        return takes > limit ? { code: 124, output } : { code, output };
    };
    const install = () =>
        installBrowsers({
            browsers: ["chromium", "firefox"],
            run,
            now: () => clock,
            log: (line) => lines.push(line),
        });
    // The commands of the package half, which run one after another.
    const packageCalls = () => calls.filter((line) => !line.endsWith(FETCH_BROWSERS));
    const count = (part: string) => calls.filter((line) => line.endsWith(part)).length;
    return { install, calls, packageCalls, count, written, lines };
}

// The download is the one thing a limit may interrupt: an unpacking cut off leaves dpkg broken.
function expectLimitsOnDownloadsOnly(calls: string[]) {
    for (const line of calls.filter((one) => one.includes("timeout"))) {
        expect(line).toMatch(
            /apt-get update$|apt-get install .*--download-only|npx playwright install /,
        );
    }
}

const STALLS = { takes: 10_000 };

describe("installBrowsers", () => {
    it("fetches, unpacks and checks in one try when the mirror is healthy", async () => {
        const { install, calls, packageCalls, written, lines } = machine();
        await install();
        expect(packageCalls()).toEqual([
            "cat /etc/apt/apt-mirrors.txt",
            "sudo tee /etc/apt/apt-mirrors.txt",
            `sudo timeout --kill-after=10 120 ${UPDATE}`,
            DRY_RUN,
            `sudo timeout --kill-after=10 115 ${DOWNLOAD}`,
            UNPACK,
            DRY_RUN,
        ]);
        expect(calls).toContain(`timeout --kill-after=10 920 ${FETCH_BROWSERS}`);
        expect(written).toEqual([MIRRORS]);
        expect(lines).toContain(`try 1 of 3: system packages from ${FIRST}, limit 120 s`);
        expect(lines).toContain("try 1 of 3: done after 25 s");
        expect(lines).toContain("chromium downloaded");
        expectLimitsOnDownloadsOnly(calls);
    });

    it("goes on from the second mirror when the first one stalls", async () => {
        const { install, calls, count, written, lines } = machine({
            [DOWNLOAD]: [STALLS, { takes: 20 }],
        });
        await install();
        expect(written.map((text) => mirrorsIn(text))).toEqual([
            [FIRST, SECOND, THIRD],
            [SECOND, FIRST, THIRD],
        ]);
        expect(count(UPDATE)).toBe(1);
        expect(calls).toContain(`sudo timeout --kill-after=10 120 ${DOWNLOAD}`);
        expect(lines).toContain("try 1 of 3: ended at its limit after 120 s");
        expect(lines).toContain("try 2 of 3: done after 20 s");
        expect(count(UNPACK)).toBe(1);
        expectLimitsOnDownloadsOnly(calls);
    });

    it("counts a download that had to be killed as ended at its limit", async () => {
        const { install, count, lines } = machine({
            [DOWNLOAD]: [{ code: 137, takes: 120 }, { takes: 20 }],
            [UPDATE]: [{}],
        });
        await install();
        expect(lines).toContain("try 1 of 3: ended at its limit after 120 s");
        expect(count(UPDATE)).toBe(1);
    });

    it("repeats an update that was cut off", async () => {
        const { install, calls, count, lines } = machine({ [UPDATE]: [STALLS, { takes: 5 }] });
        await install();
        expect(count(UPDATE)).toBe(2);
        expect(count(DOWNLOAD)).toBe(1);
        expect(lines).toContain("try 1 of 3: ended at its limit after 120 s");
        expectLimitsOnDownloadsOnly(calls);
    });

    it("starts the next try at once, with a new update, after one that failed by itself", async () => {
        const { install, calls, count, lines } = machine({
            [DOWNLOAD]: [{ code: 100, takes: 10 }, { takes: 20 }],
            [DRY_RUN]: [{ code: 1, output: MISSING }, { code: 1, output: MISSING }, {}],
        });
        await install();
        expect(count(UPDATE)).toBe(2);
        expect(lines).toContain("try 1 of 3: failed with exit code 100 after 15 s");
        // The second try begins at second 15 and may last until second 240.
        expect(calls).toContain(`sudo timeout --kill-after=10 225 ${UPDATE}`);
        expectLimitsOnDownloadsOnly(calls);
    });

    it("gives the last try the first mirror and all the time that is left", async () => {
        const { install, calls, written, lines } = machine({
            [DOWNLOAD]: [STALLS, STALLS, { takes: 600 }],
        });
        await install();
        expect(mirrorsIn(written[2] ?? "")[0]).toBe(FIRST);
        expect(calls).toContain(`sudo timeout --kill-after=10 680 ${DOWNLOAD}`);
        expect(lines).toContain("try 3 of 3: done after 600 s");
        expectLimitsOnDownloadsOnly(calls);
    });

    it("names the install and every try when none succeeds, and unpacks nothing", async () => {
        const { install, calls, count } = machine({ [DOWNLOAD]: [STALLS] });
        await expect(install()).rejects.toThrow(
            "browser install: no try fetched the system packages: " +
                `try 1 of 3 from ${FIRST} ended at its limit after 120 s; ` +
                `try 2 of 3 from ${SECOND} ended at its limit after 120 s; ` +
                `try 3 of 3 from ${FIRST} ended at its limit after 680 s`,
        );
        expect(count(UNPACK)).toBe(0);
        expectLimitsOnDownloadsOnly(calls);
    });

    it("downloads and unpacks nothing when nothing is missing", async () => {
        const { install, calls, count } = machine({ [DRY_RUN]: [{}] });
        await install();
        expect(calls.filter((line) => line.includes("apt-get install"))).toEqual([]);
        expect(count(DRY_RUN)).toBe(1);
    });

    it("quotes a dry run it cannot read", async () => {
        const { install } = machine({ [DRY_RUN]: [{ code: 1, output: "needs: libone" }] });
        await expect(install()).rejects.toThrow("needs: libone");
    });

    it.each([
        ["no mirror list", { code: 1, output: "No such file or directory" }],
        ["a single mirror", { output: `${FIRST}\n` }],
    ])("makes its tries against apt's sources as they are with %s", async (_, list) => {
        const { install, written, lines } = machine({
            "cat /etc/apt/apt-mirrors.txt": [list],
            [DOWNLOAD]: [STALLS, { takes: 20 }],
        });
        await install();
        expect(written).toEqual([]);
        expect(lines[0]).toContain("every try uses apt's sources as they are");
        expect(lines).toContain("try 2 of 3: done after 20 s");
    });

    it("stops when the mirror list cannot be written", async () => {
        const { install, count } = machine({
            "sudo tee /etc/apt/apt-mirrors.txt": [{ code: 1, output: "read-only" }],
        });
        await expect(install()).rejects.toThrow("cannot write /etc/apt/apt-mirrors.txt: read-only");
        expect(count(UPDATE)).toBe(0);
    });

    it.each([
        [1, "failed with exit code 1"],
        [124, "ended at its limit of 920 s"],
    ])("names a browser download that exits with %i", async (code, how) => {
        const { install } = machine({ [FETCH_BROWSERS]: [{ code }] });
        await expect(install()).rejects.toThrow(`the download of chromium and firefox ${how}`);
    });

    it("names a failed unpacking, and packages still missing after one", async () => {
        const failed = machine({ [UNPACK]: [{ code: 100 }] });
        await expect(failed.install()).rejects.toThrow(
            "unpacking the system packages failed with exit code 100",
        );
        const incomplete = machine({ [DRY_RUN]: [{ code: 1, output: MISSING }] });
        await expect(incomplete.install()).rejects.toThrow(
            "system packages still missing after the install: libone, libtwo:amd64",
        );
    });
});

it("keeps all tries and the grace period within sixteen minutes", () => {
    expect(LIMITS.tries[0]).toBeGreaterThan(57);
    expect(LIMITS.tries[0]).toBeLessThanOrEqual(180);
    expect(LIMITS.lastTryEnds + LIMITS.grace).toBeLessThan(960);
});

it("reads mirrors by priority and writes the chosen one in front", () => {
    const text = `# mirrors\n${SECOND} priority:2\n\n${THIRD}\n${FIRST}\tpriority:1\n`;
    expect(mirrorsIn(text)).toEqual([FIRST, SECOND, THIRD]);
    expect(mirrorList([FIRST, SECOND, THIRD], THIRD)).toBe(
        `${THIRD}\tpriority:1\n${FIRST}\tpriority:2\n${SECOND}\tpriority:3\n`,
    );
});

it("reads the names of a dry run only when their number is the one it announces", () => {
    expect(missingPackages(`a notice\n${MISSING}`)).toEqual(["libone", "libtwo:amd64"]);
    expect(() => missingPackages(MISSING.replace("(2)", "(3)"))).toThrow("libone");
});

it("exits 1 with one error line when the install fails", () => {
    // No command resolves on an empty PATH, so nothing of the machine is touched.
    const empty = mkdtempSync(join(tmpdir(), "klimpi-path-"));
    try {
        const run = spawnSync(process.execPath, [resolve("dev/install-browsers.mjs")], {
            env: { PATH: empty },
            encoding: "utf8",
        });
        expect(run.status).toBe(1);
        const errors = run.stdout.split("\n").filter((line) => line.startsWith("::error"));
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("::error title=Browser install failed::browser install: ");
        expect(errors[0]).toContain("try 3 of 3");
    } finally {
        rmSync(empty, { recursive: true, force: true });
    }
});
