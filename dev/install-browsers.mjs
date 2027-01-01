// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Installs Playwright's browsers and the system packages they need on a CI runner.
//
// `playwright install --with-deps` downloads and unpacks in one piece, so a limit on it
// could cut dpkg off in the middle of unpacking, and apt moves to another mirror only on an
// error or on silence, never when a mirror trickles. The steps are therefore taken apart:
// the downloads run under a limit, a try that runs into its limit is followed by one
// from another mirror, and the unpacking runs without one.
//
// Usage: node dev/install-browsers.mjs [browser...]   (chromium and firefox by default)

import { spawn } from "node:child_process";
import { constants } from "node:os";

const MIRROR_FILE = "/etc/apt/apt-mirrors.txt";

// Seconds from the start of the script: when the first tries end, and when the last one
// does. `grace` is the time between SIGTERM and SIGKILL. apt's http method uses it to stamp
// a partial file with the server's date, without which the next run fetches it from the start.
export const LIMITS = { tries: [120, 240], lastTryEnds: 920, grace: 10 };

// What `timeout` exits with when it ended the command: by SIGTERM, and by SIGKILL.
const ENDED_AT_LIMIT = new Set([124, 137]);

const APT_INSTALL = ["install", "-y", "--no-install-recommends"];

// The mirror addresses of an apt mirror list, in order of priority.
export function mirrorsIn(text) {
    return text
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "" && !line.startsWith("#"))
        .map((line) => ({
            address: line.split(/\s+/)[0],
            priority: Number(line.match(/\spriority:(\d+)/)?.[1] ?? Number.MAX_SAFE_INTEGER),
        }))
        .sort((a, b) => a.priority - b.priority)
        .map(({ address }) => address);
}

// The text of a mirror list with `first` in front and the others behind it in their order.
export function mirrorList(mirrors, first) {
    return [first, ...mirrors.filter((mirror) => mirror !== first)]
        .map((mirror, index) => `${mirror}\tpriority:${index + 1}\n`)
        .join("");
}

// The packages a dry run of `playwright install-deps` names as missing.
export function missingPackages(output) {
    const lines = output.split("\n");
    const header = lines.findIndex((line) => /^Missing system dependencies \(\d+\):/.test(line));
    const names = [];
    for (const line of header < 0 ? [] : lines.slice(header + 1)) {
        const name = line.match(/^ {2}(\S+)\s*$/);
        if (!name) {
            break;
        }
        names.push(name[1]);
    }
    if (names.length === 0 || names.length !== Number(lines[header].match(/\((\d+)\)/)[1])) {
        throw new Error(`cannot read the missing packages from Playwright's dry run:\n${output}`);
    }
    return names;
}

// Runs a command and resolves to its exit code, 128 plus the number of a signal that ended
// it, and to its output when `quiet` holds that back from the log.
function execute(command, args, { env = {}, input, quiet = false } = {}) {
    return new Promise((resolve) => {
        const out = quiet ? "pipe" : "inherit";
        const child = spawn(command, args, {
            env: { ...process.env, ...env },
            stdio: [input === undefined ? "ignore" : "pipe", out, out],
        });
        let output = "";
        for (const stream of [child.stdout, child.stderr]) {
            stream?.setEncoding("utf8").on("data", (text) => {
                output += text;
            });
        }
        child.on("error", (error) => resolve({ code: 127, output: error.message }));
        child.on("close", (code, signal) =>
            resolve({ code: code ?? 128 + constants.signals[signal], output }),
        );
        child.stdin?.on("error", () => {});
        child.stdin?.end(input);
    });
}

async function installPackages({ browsers, limits, run, log, elapsed }) {
    const listMissing = async () => {
        const dryRun = ["playwright", "install-deps", "--dry-run", ...browsers];
        const { code, output } = await run("npx", dryRun, { quiet: true });
        return code === 0 ? [] : missingPackages(output);
    };

    const list = await run("cat", [MIRROR_FILE], { quiet: true });
    const mirrors = list.code === 0 ? mirrorsIn(list.output) : [];
    if (mirrors.length < 2) {
        const found = list.code === 0 ? `${mirrors.length} mirror(s)` : "no mirror list";
        log(`${MIRROR_FILE}: ${found}, so every try uses apt's sources as they are`);
    }

    const ends = [...limits.tries, limits.lastTryEnds];
    const attempts = [];
    let listsCurrent = false;
    let packages = null;

    // One try: resolves to the exit code of the download that ended it, or to 0.
    const attempt = async (end) => {
        const download = async (args) => {
            // `timeout 0` would mean no limit at all.
            const left = Math.floor(end - elapsed());
            if (left < 1) {
                return 124;
            }
            // Root's `timeout` signals its whole process group, which reaches apt-get and
            // the http method it started; a signal without root's rights reaches neither.
            const limit = ["timeout", `--kill-after=${limits.grace}`, String(left)];
            return (await run("sudo", [...limit, "apt-get", ...args])).code;
        };
        if (!listsCurrent) {
            const code = await download(["update"]);
            if (code !== 0) {
                return code;
            }
            listsCurrent = true;
            packages = await listMissing();
        }
        if (packages.length === 0) {
            return 0;
        }
        return download([...APT_INSTALL, "--download-only", ...packages]);
    };

    let fetched = false;
    for (const [index, end] of ends.entries()) {
        const mirror = mirrors.length > 1 ? mirrors[index % 2] : null;
        const name = mirror ?? mirrors[0] ?? "apt's own sources";
        const title = `try ${index + 1} of ${ends.length}`;
        log(`${title}: system packages from ${name}, limit ${end} s`);
        const began = elapsed();
        if (mirror) {
            const written = await run("sudo", ["tee", MIRROR_FILE], {
                input: mirrorList(mirrors, mirror),
                quiet: true,
            });
            if (written.code !== 0) {
                throw new Error(`cannot write ${MIRROR_FILE}: ${written.output}`);
            }
        }
        const code = await attempt(end);
        const atLimit = ENDED_AT_LIMIT.has(code);
        const failure = atLimit ? "ended at its limit" : `failed with exit code ${code}`;
        const how = `${code === 0 ? "done" : failure} after ${Math.round(elapsed() - began)} s`;
        log(`${title}: ${how}`);
        if (code === 0) {
            fetched = true;
            break;
        }
        attempts.push(`${title} from ${name} ${how}`);
        // A failed download may come from lists that no longer match the mirror.
        if (!atLimit) {
            listsCurrent = false;
        }
    }
    if (!fetched) {
        throw new Error(`no try fetched the system packages: ${attempts.join("; ")}`);
    }
    if (packages.length === 0) {
        log("no system package is missing");
        return;
    }

    const unpack = [...APT_INSTALL, "--no-download", ...packages];
    const { code } = await run("sudo", ["apt-get", ...unpack]);
    if (code !== 0) {
        throw new Error(`unpacking the system packages failed with exit code ${code}`);
    }
    const missing = await listMissing();
    if (missing.length > 0) {
        throw new Error(`system packages still missing after the install: ${missing.join(", ")}`);
    }
}

async function downloadBrowsers({ browsers, limits, run, log }) {
    const { code, output } = await run(
        "timeout",
        [
            `--kill-after=${limits.grace}`,
            String(limits.lastTryEnds),
            ...["npx", "playwright", "install", ...browsers],
        ],
        // The packages a browser needs may still be on their way.
        { env: { PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS: "1" }, quiet: true },
    );
    // In one piece, since apt writes to the same log in the meantime.
    log(output.trimEnd());
    if (code !== 0) {
        const how = ENDED_AT_LIMIT.has(code)
            ? `ended at its limit of ${limits.lastTryEnds} s`
            : `failed with exit code ${code}`;
        throw new Error(`the download of ${browsers.join(" and ")} ${how}`);
    }
}

// Resolves when the browsers and their system packages are installed, and rejects with every
// cause otherwise. Both halves are awaited even when one fails, so nothing outlives the call.
export async function installBrowsers({
    browsers,
    limits = LIMITS,
    run = execute,
    now = () => performance.now() / 1000,
    log = console.log,
}) {
    const start = now();
    const context = { browsers, limits, run, log, elapsed: () => now() - start };
    const results = await Promise.allSettled([installPackages(context), downloadBrowsers(context)]);
    const causes = results.flatMap((one) =>
        one.status === "rejected" ? [one.reason.message] : [],
    );
    if (causes.length > 0) {
        throw new Error(`browser install: ${causes.join("; ")}`);
    }
}

if (import.meta.main) {
    const named = process.argv.slice(2);
    try {
        await installBrowsers({ browsers: named.length > 0 ? named : ["chromium", "firefox"] });
    } catch (error) {
        // A workflow command ends at the line break, so the message carries its own encoded.
        const message = error.message
            .replaceAll("%", "%25")
            .replaceAll("\r", "%0D")
            .replaceAll("\n", "%0A");
        console.log(`::error title=Browser install failed::${message}`);
        process.exitCode = 1;
    }
}
