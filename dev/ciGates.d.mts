// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Types for dev/ciGates.mjs, which stays plain JavaScript so the parity gate and the local
// runner run with Node alone.

export type JobGates = { job: string; wrappers: string[] };

export const SETUP_COMMANDS: Set<string>;
export const HEAVY: Set<string>;
export function gatesInWorkflow(path?: string): {
    wrappers: string[];
    raw: { job: string; command: string }[];
    jobs: JobGates[];
};
export function stranded(
    jobs: JobGates[],
    heavy: Set<string>,
): { job: string; gate: string; after: string }[];
