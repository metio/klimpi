// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Shows on a real Ubuntu runner what stand-ins cannot: that a try of
// dev/install-browsers.mjs ends with every process it started, that no lock is left, and
// that the next mirror is asked only for the rest of a package the first one cut short.
//
// Two local mirrors pass requests on to archive.ubuntu.com and record them. A stalling one
// sends half of a package and then a few bytes per second, which apt takes for a slow
// mirror, not for a dead one.
//
// It rewrites the machine's mirror list and installs packages, so it runs only in CI.
//
// Usage: node dev/check-install-browsers.mjs stall|fail

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { get } from "node:https";
import { chromium, firefox } from "playwright";
import { installBrowsers, mirrorList } from "./install-browsers.mjs";

const UPSTREAM = "https://archive.ubuntu.com";
// Packages a stalling mirror serves whole before it stalls.
const WHOLE = 3;

// A mirror on a local port. With `stalls`, every package after the first three stops halfway.
async function startMirror(stalls) {
    const requests = [];
    const server = createServer((request, response) => {
        const isPackage = request.url.endsWith(".deb");
        const entry = { path: request.url, range: request.headers.range, status: null };
        if (isPackage) {
            requests.push(entry);
        }
        const stalled = stalls && isPackage && requests.length > WHOLE;
        const headers = { ...request.headers, host: new URL(UPSTREAM).host };
        delete headers.connection;
        const upstream = get(`${UPSTREAM}${request.url}`, { headers }, (answer) => {
            entry.status = answer.statusCode;
            const passed = { ...answer.headers };
            delete passed.connection;
            delete passed["keep-alive"];
            response.writeHead(answer.statusCode, passed);
            if (stalled && answer.statusCode < 300) {
                trickle(answer, response);
            } else {
                answer.pipe(response);
            }
        });
        upstream.on("error", () => response.destroy());
        response.on("close", () => upstream.destroy());
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = `http://127.0.0.1:${server.address().port}/ubuntu/`;
    return { address, requests, close: () => server.closeAllConnections() ?? server.close() };
}

// Sends half of the body at once and the rest at two bytes per second.
async function trickle(answer, response) {
    const chunks = [];
    try {
        for await (const chunk of answer) {
            chunks.push(chunk);
        }
    } catch {
        response.destroy();
        return;
    }
    const body = Buffer.concat(chunks);
    let sent = Math.floor(body.length / 2);
    response.write(body.subarray(0, sent));
    const timer = setInterval(() => {
        response.write(body.subarray(sent, sent + 2));
        sent += 2;
        if (sent >= body.length) {
            clearInterval(timer);
            response.end();
        }
    }, 1000);
    response.on("close", () => clearInterval(timer));
}

function output(command, args) {
    const run = spawnSync(command, args, { encoding: "utf8" });
    assert.equal(run.status, 0, `${command} ${args.join(" ")}: ${run.stderr}`);
    return run.stdout;
}

// The apt and dpkg processes of the machine, apt's download methods included.
function packageProcesses() {
    return output("ps", ["-eo", "pid=,args="])
        .split("\n")
        .filter((line) => /(^|[\s/])(apt-get|dpkg)(\s|$)|\/apt\/methods\//.test(line));
}

// Visible on the run's page without opening the log.
const report = (text) => console.log(`::notice title=Browser install check::${text}`);

// Runs the install against two local mirrors, and looks at the machine the moment the first
// try has ended, before the second one starts.
async function installFrom(mirrors, limits) {
    const list = spawnSync("sudo", ["tee", "/etc/apt/apt-mirrors.txt"], {
        input: mirrorList(
            mirrors.map(({ address }) => address),
            mirrors[0].address,
        ),
    });
    assert.equal(list.status, 0, "the mirror list could not be written");
    const seen = { lines: [], left: null };
    const log = (line) => {
        console.log(line);
        seen.lines.push(line);
        if (/^try 1 of 3: (done|ended|failed)/.test(line)) {
            seen.left = packageProcesses();
        }
    };
    const browsers = ["chromium", "firefox"];
    const error = await installBrowsers({ browsers, limits, log }).then(
        () => null,
        (reason) => reason,
    );
    return { ...seen, error };
}

function expectStalledFirstTry({ lines, left }, { requests }) {
    assert.ok(
        lines.some((line) => line.startsWith("try 1 of 3: ended at its limit")),
        "the first try did not end at its limit",
    );
    assert.deepEqual(left, [], "processes of the first try are still running");
    assert.ok(requests.length > WHOLE, `the first mirror got ${requests.length} package requests`);
    report("the first try ended at its limit and left no apt or dpkg process");
}

const scenarios = {
    async stall() {
        const first = await startMirror(true);
        const second = await startMirror(false);
        const limits = { tries: [40, 200], lastTryEnds: 260, grace: 10 };
        const result = await installFrom([first, second], limits);
        first.close();
        second.close();
        console.log(JSON.stringify({ first: first.requests, second: second.requests }, null, 2));

        expectStalledFirstTry(result, first);
        const whole = first.requests.slice(0, WHOLE).map(({ path }) => path);
        const cut = first.requests[WHOLE].path;
        const again = second.requests.filter(({ path }) => whole.includes(path));
        assert.deepEqual(again, [], "the second mirror was asked for a package already fetched");
        const rest = second.requests.filter(({ path }) => path === cut);
        assert.equal(rest.length, 1, `the second mirror got ${rest.length} requests for ${cut}`);
        assert.match(rest[0].range ?? "", /^bytes=[1-9]\d*-$/, "the partial file was not resumed");
        assert.equal(rest[0].status, 206, "the range request was not answered with the rest");
        report(`the second mirror resumed ${cut} with ${rest[0].range} and answered 206`);

        assert.equal(result.error, null, `the install failed: ${result.error?.message}`);
        for (const browser of [chromium, firefox]) {
            const running = await browser.launch();
            report(`${browser.name()} ${running.version()} starts`);
            await running.close();
        }
    },

    async fail() {
        const first = await startMirror(true);
        const second = await startMirror(true);
        const limits = { tries: [40, 50], lastTryEnds: 60, grace: 10 };
        const began = performance.now();
        const result = await installFrom([first, second], limits);
        const seconds = (performance.now() - began) / 1000;
        first.close();
        second.close();

        expectStalledFirstTry(result, first);
        assert.ok(result.error, "the install succeeded from two stalling mirrors");
        for (const { address } of [first, second]) {
            assert.ok(result.error.message.includes(address), `the error does not name ${address}`);
        }
        const total = limits.lastTryEnds + limits.grace;
        assert.ok(seconds <= total + 5, `the install took ${seconds} s of ${total} s`);
        assert.deepEqual(packageProcesses(), [], "processes of the install are still running");
        assert.equal(output("sudo", ["dpkg", "--audit"]), "", "dpkg was left half done");
        report(`rejected after ${Math.round(seconds)} s with: ${result.error.message}`);
    },
};

const scenario = scenarios[process.argv[2]];
if (!scenario || process.env.GITHUB_ACTIONS !== "true") {
    console.error("Usage, on a CI runner only: node dev/check-install-browsers.mjs stall|fail");
    process.exit(2);
}
try {
    await scenario();
} catch (error) {
    console.error(error);
    const message = String(error.message).replaceAll("%", "%25").replaceAll("\n", "%0A");
    console.log(`::error title=Browser install check failed::${message}`);
    process.exit(1);
}
