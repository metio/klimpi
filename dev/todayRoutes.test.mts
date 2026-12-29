// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { EAR_ITEMS } from "../core/earCatalog.ts";
import { type TodayInput, todayTasks } from "../core/today.ts";
import { readPages } from "./pages.mjs";

// The edge redirects for retired pages only answer a full page load. A task is followed
// by the client router, which knows nothing but the route table, so a destination missing
// there lands the player on the not-found page.

const patterns = readPages().map(
    ({ path }: { path: string }) => new RegExp(`^${path.replace(/:[^/]+/g, "[^/]+")}/?$`),
);

const isRoute = (to: string) => {
    const path = to.replace(/[?#].*$/, "");
    return patterns.some((pattern: RegExp) => pattern.test(path));
};

const destinations = (overrides: Partial<TodayInput>) =>
    todayTasks({
        due: [],
        dailyDoneToday: true,
        assignment: null,
        suggestion: null,
        ...overrides,
    }).map((task) => task.to);

const ear = { id: EAR_ITEMS[0]?.id ?? "", kind: "ear" as const };
const piece = { id: "a-piece", kind: "piece" as const };

describe("the destinations of today's tasks", () => {
    it.each<[string, Partial<TodayInput>]>([
        ["nothing queued", {}],
        ["one due piece", { due: [piece] }],
        ["one due ear item", { due: [ear] }],
        ["one due ear item the catalogue does not know", { due: [{ id: "ear-x", kind: "ear" }] }],
        ["several due items", { due: [piece, ear] }],
        ["the daily still to do", { dailyDoneToday: false }],
        [
            "an open assignment",
            { assignment: { name: "First steps", step: 1, total: 2, scoreId: "a-piece" } },
        ],
        ["a suggested piece", { suggestion: { ...piece, title: "A piece" } }],
        ["a suggested ear item", { suggestion: { ...ear, title: "An ear item" } }],
    ])("are all routes with %s", (_name, overrides) => {
        const found = destinations(overrides);

        expect(found).not.toEqual([]);
        expect(found.filter((to) => !isRoute(to))).toEqual([]);
    });

    it("are judged by a matcher that tells a route from a retired page", () => {
        expect(isRoute("/play/x")).toBe(true);
        expect(isRoute("/library")).toBe(false);
    });
});
