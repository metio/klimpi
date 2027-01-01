// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Types for dev/install-browsers.mjs, which stays plain JavaScript so a workflow can run it
// with Node alone.

export type Limits = { tries: number[]; lastTryEnds: number; grace: number };
export type Run = (
    command: string,
    args: string[],
    options?: { env?: Record<string, string>; input?: string; quiet?: boolean },
) => Promise<{ code: number; output: string }>;

export const LIMITS: Limits;
export function mirrorsIn(text: string): string[];
export function mirrorList(mirrors: string[], first: string): string;
export function missingPackages(output: string): string[];
export function installBrowsers(options: {
    browsers: string[];
    limits?: Limits;
    run?: Run;
    now?: () => number;
    log?: (line: string) => void;
}): Promise<void>;
