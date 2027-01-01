// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type Surface, useSurfaceOwner } from "./useSurfaceOwner";

// Records each stop with the owner that stood while it ran.
function harness() {
    const stopped: string[] = [];
    let surface: Surface | null = null;
    const record =
        (part: string) =>
        ({ ringOut }: { ringOut: boolean }) => {
            stopped.push(`${part}${ringOut ? " ringing" : ""} under ${surface?.read().kind}`);
        };
    const view = renderHook(() =>
        useSurfaceOwner({
            study: record("study"),
            playback: record("playback"),
            selfPaced: record("selfPaced"),
            keepUp: record("keepUp"),
        }),
    );
    surface = view.result.current.surface;
    return { view, stopped, surface };
}

describe("useSurfaceOwner", () => {
    it("answers who holds the surface before the change has rendered", () => {
        const { view, surface } = harness();
        act(() => {
            surface.take({ kind: "listen" });
            expect(surface.read()).toEqual({ kind: "listening" });
            expect(view.result.current.owner).toEqual({ kind: "idle" });
        });
        expect(view.result.current.owner).toEqual({ kind: "listening" });
    });

    it("changes the owner first and stops the old one second", () => {
        const { stopped, surface } = harness();
        act(() => void surface.take({ kind: "practise", study: true }));
        stopped.length = 0;
        act(() => void surface.take({ kind: "listen" }));
        expect(stopped).toEqual(["study under listening", "selfPaced under listening"]);
    });

    it("ignores an end that arrives after somebody else took over", () => {
        const { surface } = harness();
        act(() => {
            const listening = surface.take({ kind: "listen" });
            surface.take({ kind: "keepUp" });
            surface.end(listening ?? -1);
        });
        expect(surface.read()).toEqual({ kind: "keepingUp" });
    });

    it("gives the surface up when the standing owner ends, stopping nothing", () => {
        const { stopped, surface } = harness();
        act(() => {
            const claim = surface.take({ kind: "listen" });
            stopped.length = 0;
            surface.end(claim ?? -1);
        });
        expect(surface.read()).toEqual({ kind: "idle" });
        expect(stopped).toEqual([]);
    });

    it("begins the run of a study once, and not after it was released", () => {
        const { surface } = harness();
        act(() => {
            const first = surface.take({ kind: "practise", study: true }) ?? -1;
            expect(surface.begin(first)).toBe(true);
            expect(surface.begin(first)).toBe(false);
            const second = surface.take({ kind: "practise", study: true }) ?? -1;
            surface.release();
            expect(surface.begin(second)).toBe(false);
        });
        expect(surface.read()).toEqual({ kind: "idle" });
    });

    it("answers whether a request would be granted without changing anything", () => {
        const { stopped, surface } = harness();
        act(() => void surface.take({ kind: "keepUp" }));
        stopped.length = 0;
        expect(surface.admits({ kind: "listen" })).toBe(false);
        expect(surface.admits({ kind: "practise", study: false })).toBe(true);
        expect(surface.take({ kind: "listen" })).toBeNull();
        expect(surface.read()).toEqual({ kind: "keepingUp" });
        expect(stopped).toEqual([]);
    });

    it("lets the last notes ring when a release says so", () => {
        const { stopped, surface } = harness();
        act(() => surface.release({ ringOut: true }));
        expect(stopped).toEqual(["playback ringing under idle", "selfPaced ringing under idle"]);
    });

    it("keeps one surface object across renders", () => {
        const { view, surface } = harness();
        view.rerender();
        expect(view.result.current.surface).toBe(surface);
    });
});
