// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeComposition } from "../../core/composition";
import { fakeAudioEngine } from "../adapters/fakeAudioEngine";
import { fakeMidi } from "../adapters/fakeMidi";
import { MidiProvider } from "../contexts/midi";
import { m } from "../paraglide/messages.js";
import { switchOn, toggle } from "../testing/controls";
import { renderWithServices } from "../testing/renderWithServices";
import Compose from "./compose";

// The engraver needs a real layout engine, and no test here reads the staff.
vi.mock("../hooks/useStaffSketch", () => ({ useStaffSketch: () => null }));

// At 120 beats a minute a beat is half a second and the 4/4 count-in two seconds, after
// the click's own lead of a tenth.
const TEMPO = 120;
const BEAT_S = 0.5;
const PAST_THE_DOWNBEAT_MS = 2_500;

// Six notes, one a second, so a playback that was not stopped has plenty left to strike.
const TAKE = encodeComposition({
    notes: Array.from({ length: 6 }, (_, index) => ({
        pitch: 60 + index,
        startMs: index * 1_000,
        durationMs: 400,
        velocity: 90,
    })),
    tempo: TEMPO,
    beatsPerBar: 4,
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
    cleanup();
    vi.useRealTimers();
});

function mount() {
    const audio = fakeAudioEngine();
    // The audio clock runs with the timers, as it does in a browser.
    audio.now = () => performance.now() / 1000;
    renderWithServices(
        <MemoryRouter initialEntries={[`/compose?c=${encodeURIComponent(TAKE)}`]}>
            <MidiProvider>
                <Compose />
            </MidiProvider>
        </MemoryRouter>,
        { audio, midi: fakeMidi() },
    );
    return audio;
}

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

// How many clicks a stretch of time queues.
function clicksDuring(audio: ReturnType<typeof fakeAudioEngine>, ms: number): number {
    const before = audio.clicks.length;
    pass(ms);
    return audio.clicks.length - before;
}

describe("the compose transport", () => {
    it("stops the playback when Count in is pressed during it", () => {
        const audio = mount();
        press(m.compose_play());
        pass(500);
        press(m.compose_count_in());
        pass(10_000);
        expect(audio.strikes.map((strike) => strike.note)).toEqual([60]);
    });

    it("keeps the player's metronome, and its pulse, across full screen", () => {
        const audio = mount();
        toggle(m.compose_metronome_label);
        pass(700);
        const before = audio.clicks.length;
        press(m.compose_count_in());
        pass(PAST_THE_DOWNBEAT_MS);
        press(m.action_exit_fullscreen());
        pass(2_000);

        expect(switchOn(m.compose_metronome_label)).toBe(true);
        const times = audio.clicks.slice(before).map((click) => click.time);
        expect(times.length).toBeGreaterThanOrEqual(8);
        for (const [index, time] of times.slice(1).entries()) {
            expect(time - (times[index] ?? 0)).toBeCloseTo(BEAT_S);
        }
    });

    it("clicks on after a count-in until full screen ends, leaving the switch alone", () => {
        const audio = mount();
        press(m.compose_set_checkpoint());
        press(m.compose_count_in());
        pass(PAST_THE_DOWNBEAT_MS);
        expect(switchOn(m.compose_metronome_label)).toBe(false);
        expect(clicksDuring(audio, 2_000)).toBeGreaterThan(0);

        // Retrying the tail is what the checkpoint is for, so the player keeps the click.
        press(m.compose_reset_checkpoint_at({ count: 6 }));
        expect(clicksDuring(audio, 2_000)).toBeGreaterThan(0);

        // Clearing starts the take over, and is asked for twice.
        press(m.compose_clear());
        press(m.compose_clear_confirm());
        expect(clicksDuring(audio, 2_000)).toBeGreaterThan(0);

        press(m.action_exit_fullscreen());
        expect(clicksDuring(audio, 2_000)).toBe(0);
        expect(switchOn(m.compose_metronome_label)).toBe(false);
    });

    it("records from the count-in's downbeat", () => {
        const audio = mount();
        press(m.compose_clear());
        press(m.compose_clear_confirm());
        press(m.compose_count_in());
        // The downbeat falls 2100 ms after the press, so this note lands 400 ms into the take.
        pass(PAST_THE_DOWNBEAT_MS);
        act(() => window.__klimpi?.play(72));
        pass(100);
        act(() => window.__klimpi?.release(72));

        press(m.compose_play());
        pass(350);
        expect(audio.strikes).toHaveLength(0);
        pass(100);
        expect(audio.strikes.map((strike) => strike.note)).toEqual([72]);
    });

    it("ends the count-in's click when the take is played", () => {
        const audio = mount();
        press(m.compose_count_in());
        pass(PAST_THE_DOWNBEAT_MS);
        press(m.compose_play());
        expect(clicksDuring(audio, 2_000)).toBe(0);
        expect(audio.strikes.length).toBeGreaterThan(0);
    });
});
