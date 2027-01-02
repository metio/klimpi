// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalibrationSample } from "../../../core/micCalibration";
import { type FakePitch, fakePitch } from "../../adapters/fakePitch";
import { memoryStore } from "../../adapters/memoryStore";
import { MidiProvider, useMidiInput } from "../../contexts/midi";
import { m } from "../../paraglide/messages.js";
import { fakeAudioContext } from "../../testing/fakeAudioContext";
import { renderWithServices } from "../../testing/renderWithServices";
import { MicConnect } from "./micConnect";

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

// A probe on the shared note funnel: mic notes must reach the same subscribers
// a MIDI keyboard feeds, or practice would never hear the piano.
function FunnelProbe({ heard }: { heard: Array<{ note: number; device: string }> }) {
    useMidiInput({
        onNoteOn: (event) => heard.push({ note: event.note, device: event.device }),
    });
    return null;
}

const mount = (pitch = fakePitch(), heard: Array<{ note: number; device: string }> = []) =>
    renderWithServices(
        <MidiProvider>
            <MicConnect />
            <FunnelProbe heard={heard} />
        </MidiProvider>,
        { pitch },
    );

describe("MicConnect", () => {
    it("starts listening and shows the note it hears, live", async () => {
        const pitch = fakePitch();
        mount(pitch);

        fireEvent.click(screen.getByRole("button", { name: m.mic_listen() }));
        expect(await screen.findByText(m.mic_listening())).toBeTruthy();
        expect(screen.getByText(m.mic_play_something())).toBeTruthy();

        act(() => pitch.emit({ kind: "on", note: 60 }));
        expect(screen.getByText("C4")).toBeTruthy();
        // The button flips to the way back out.
        expect(screen.getByRole("button", { name: m.mic_stop() })).toBeTruthy();
    });

    it("feeds heard notes into the same funnel as MIDI, marked imprecise", async () => {
        const pitch = fakePitch();
        const heard: Array<{ note: number; device: string }> = [];
        mount(pitch, heard);

        fireEvent.click(screen.getByRole("button", { name: m.mic_listen() }));
        await waitFor(() => expect(pitch.listening()).toBe(true));

        act(() => pitch.emit({ kind: "on", note: 64 }));
        expect(heard).toEqual([{ note: 64, device: "Microphone" }]);
    });

    it("swallows the speaker's own echo — on and off — but hears the player", async () => {
        const pitch = fakePitch();
        const heard: Array<{ note: number; device: string }> = [];
        // An engine that says "I just synthesized C4": the mic hearing C4 (or
        // its octave neighbour) is our speaker, anything else is the player.
        const audio = {
            now: () => 0,
            running: () => true,
            resume: () => {},
            unlock: () => {},
            strike: () => {},
            press: () => {},
            release: () => {},
            setPedal: () => {},
            allNotesOff: () => {},
            silenceStrikes: () => {},
            click: () => () => {},
            setRoom: () => {},
            commitVoice: () => {},
            uncommitVoice: () => {},
            recentlyStruck: (note: number) => note === 60,
        };
        renderWithServices(
            <MidiProvider>
                <MicConnect />
                <FunnelProbe heard={heard} />
            </MidiProvider>,
            { pitch, audio },
        );
        fireEvent.click(screen.getByRole("button", { name: m.mic_listen() }));
        await waitFor(() => expect(pitch.listening()).toBe(true));

        act(() => pitch.emit({ kind: "on", note: 60 }));
        act(() => pitch.emit({ kind: "on", note: 64 }));
        act(() => pitch.emit({ kind: "off", note: 60 }));
        expect(heard).toEqual([{ note: 64, device: "Microphone" }]);
    });

    it("hears the player on a pitch a stopped playback had struck, once its sound is gone", async () => {
        // The real engine behind the guard: Listen strikes C4 for four seconds and is
        // stopped at once. While it rang the mic hearing C4 was our speaker; once the fade
        // is over, C4 is the player starting the piece.
        let wall = 1_000;
        vi.spyOn(performance, "now").mockImplementation(() => wall);
        const fake = fakeAudioContext();
        vi.stubGlobal("AudioContext", function FakeContext() {
            return fake.context;
        });
        vi.resetModules();
        const { webAudioEngine: audio } = await import("../../adapters/webAudioEngine");
        const pitch = fakePitch();
        const heard: Array<{ note: number; device: string }> = [];
        renderWithServices(
            <MidiProvider>
                <MicConnect />
                <FunnelProbe heard={heard} />
            </MidiProvider>,
            { pitch, audio },
        );
        fireEvent.click(screen.getByRole("button", { name: m.mic_listen() }));
        await waitFor(() => expect(pitch.listening()).toBe(true));

        const listen = Symbol("listen");
        audio.resume();
        audio.strike({ note: 60, gain: 0.3, velocity: 90, duration: 4, delay: 0, owner: listen });
        act(() => pitch.emit({ kind: "on", note: 60 }));
        act(() => pitch.emit({ kind: "off", note: 60 }));
        expect(heard).toEqual([]);

        audio.silenceStrikes(listen);
        wall += 500;
        act(() => pitch.emit({ kind: "on", note: 60 }));
        expect(heard).toEqual([{ note: 60, device: "Microphone" }]);
    });

    it("hands the saved calibration to the live detector when listening starts", async () => {
        const pitch = fakePitch();
        const calibration = { noiseFloor: 0.02, softLevel: 0.03, loudLevel: 0.2, octaveShift: -1 };
        // A device that already ran the wizard: its tuning is in the prefs store.
        const store = memoryStore({
            "klimpi:prefs": JSON.stringify({ micCalibration: calibration }),
        });
        renderWithServices(
            <MidiProvider>
                <MicConnect />
            </MidiProvider>,
            { pitch, store },
        );

        fireEvent.click(screen.getByRole("button", { name: m.mic_listen() }));
        await waitFor(() => expect(pitch.listening()).toBe(true));
        expect(pitch.lastCalibration()).toEqual(calibration);
    });

    it("says so when the microphone is declined, without crashing the page", async () => {
        mount(fakePitch("denied"));

        fireEvent.click(screen.getByRole("button", { name: m.mic_listen() }));
        expect(await screen.findByText(m.mic_denied())).toBeTruthy();
    });

    it("releases the microphone when listening stops", async () => {
        const pitch = fakePitch();
        mount(pitch);

        fireEvent.click(screen.getByRole("button", { name: m.mic_listen() }));
        await waitFor(() => expect(pitch.listening()).toBe(true));
        fireEvent.click(screen.getByRole("button", { name: m.mic_stop() }));
        expect(pitch.listening()).toBe(false);
        expect(screen.getByRole("button", { name: m.mic_listen() })).toBeTruthy();
    });
});

// Live listening and the wizard ask for the same microphone from the same panel, so each
// of these plays the two against each other through the real provider.
describe("MicConnect sharing the microphone with the calibration wizard", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        // Before the timers go back: an unmount with a pending dwell cancels it on the fakes.
        cleanup();
        vi.useRealTimers();
    });

    // start() answers through a promise; let it land and render.
    const flush = () => act(async () => {});
    const press = async (name: string) => {
        fireEvent.click(screen.getByRole("button", { name }));
        await flush();
    };
    const button = (name: string) => screen.queryByRole("button", { name });

    const hear = (pitch: FakePitch, count: number, sample: CalibrationSample) =>
        act(() => {
            for (let i = 0; i < count; i++) {
                pitch.emitSample(sample);
            }
        });
    const dwell = async () => {
        act(() => vi.advanceTimersByTime(1000));
        await flush();
    };
    // Every step but the dwell of the last one, which is where a run is saved.
    const fillEveryStep = async (pitch: FakePitch) => {
        hear(pitch, 30, { rms: 0.002, notes: [] });
        await dwell();
        hear(pitch, 12, { rms: 0.2, notes: [48] });
        await dwell();
        hear(pitch, 15, { rms: 0.02, notes: [48] });
        await dwell();
        hear(pitch, 15, { rms: 0.2, notes: [48] });
    };
    const tuneToTheEnd = async (pitch: FakePitch) => {
        await fillEveryStep(pitch);
        await dwell();
        expect(screen.getByText(m.mic_calibrate_done())).toBeTruthy();
    };

    it("offers no Stop while the wizard holds the microphone", async () => {
        const pitch = fakePitch();
        mount(pitch);
        await press(m.mic_listen());
        await press(m.mic_calibrate_start());

        expect(button(m.mic_stop())).toBeNull();

        hear(pitch, 30, { rms: 0.002, notes: [] });
        await dwell();
        expect(screen.getByText(m.mic_calibrate_note())).toBeTruthy();
    });

    it("goes back to listening, with the new tuning, once the wizard is through", async () => {
        const pitch = fakePitch();
        const { services } = mount(pitch);
        await press(m.mic_listen());
        await press(m.mic_calibrate_start());
        await tuneToTheEnd(pitch);

        expect(pitch.listening()).toBe(true);
        expect(screen.getByText(m.mic_listening())).toBeTruthy();
        const saved = services.prefs.load().micCalibration;
        expect(saved).not.toBeNull();
        expect(pitch.lastCalibration()).toEqual(saved);
    });

    it.each([
        { before: "live", listening: true },
        { before: "off", listening: false },
    ])("cancelling the wizard leaves a microphone that was $before $before", async (row) => {
        const pitch = fakePitch();
        mount(pitch);
        if (row.listening) {
            await press(m.mic_listen());
        }
        await press(m.mic_calibrate_start());
        expect(pitch.listening()).toBe(true);
        await press(m.mic_calibrate_cancel());

        expect(pitch.listening()).toBe(row.listening);
        expect(button(m.mic_stop()) !== null).toBe(row.listening);
        expect(button(m.mic_calibrate_start())).not.toBeNull();
    });

    it.each([
        { before: "live", listening: true },
        { before: "off", listening: false },
    ])("leaving the page mid-run leaves a microphone that was $before $before", async (row) => {
        const pitch = fakePitch();
        const view = mount(pitch);
        if (row.listening) {
            await press(m.mic_listen());
        }
        await press(m.mic_calibrate_start());
        view.rerender(
            <MidiProvider>
                <p>another page</p>
            </MidiProvider>,
        );
        await flush();
        expect(pitch.listening()).toBe(row.listening);
    });

    it("lets go of the microphone for good when the whole app goes away mid-run", async () => {
        const pitch = fakePitch();
        const view = mount(pitch);
        await press(m.mic_listen());
        await press(m.mic_calibrate_start());
        view.unmount();
        await flush();
        expect(pitch.listening()).toBe(false);
    });

    it.each(["Done", "leaving the page"])(
        "a finished wizard leaves a microphone switched on since alone: %s",
        async (way) => {
            const pitch = fakePitch();
            const view = mount(pitch);
            await press(m.mic_calibrate_start());
            await tuneToTheEnd(pitch);
            expect(pitch.listening()).toBe(false);

            await press(m.mic_listen());
            if (way === "Done") {
                await press(m.mic_calibrate_finish());
                expect(screen.getByText(m.mic_listening())).toBeTruthy();
            } else {
                view.rerender(
                    <MidiProvider>
                        <p>another page</p>
                    </MidiProvider>,
                );
                await flush();
            }
            expect(pitch.listening()).toBe(true);
        },
    );

    it.each([
        { when: "at the first step", fill: async () => {} },
        { when: "with the last step full and about to be saved", fill: fillEveryStep },
    ])("says the microphone stopped when it goes away $when", async ({ fill }) => {
        const pitch = fakePitch();
        const { services } = mount(pitch);
        await press(m.mic_listen());
        await press(m.mic_calibrate_start());
        await fill(pitch);
        act(() => pitch.end());
        await dwell();

        // Once, in the wizard: the panel above leaves it to the wizard.
        expect(screen.getAllByText(m.mic_ended())).toHaveLength(1);
        expect(screen.queryByText(m.mic_calibrate_done())).toBeNull();
        expect(services.prefs.load().micCalibration).toBeNull();

        await press(m.mic_calibrate_cancel());
        expect(screen.queryByText(m.mic_ended())).toBeNull();
        expect(screen.getByText(m.mic_listening())).toBeTruthy();
        expect(pitch.listening()).toBe(true);
    });

    it("says the microphone stopped when it goes away while listening", async () => {
        const pitch = fakePitch();
        mount(pitch);
        await press(m.mic_listen());
        act(() => pitch.end());

        expect(screen.getByText(m.mic_ended())).toBeTruthy();
        expect(button(m.mic_stop())).toBeNull();
        await press(m.mic_listen());
        expect(pitch.listening()).toBe(true);
        expect(screen.queryByText(m.mic_ended())).toBeNull();
    });

    it("comes back to listening after a refused tune-up, or says why it can't", async () => {
        const pitch = fakePitch();
        mount(pitch);
        await press(m.mic_listen());
        pitch.willAnswer("denied");
        await press(m.mic_calibrate_start());
        expect(screen.getAllByText(m.mic_denied())).toHaveLength(1);

        pitch.willAnswer("listening");
        await press(m.mic_calibrate_cancel());
        expect(screen.getByText(m.mic_listening())).toBeTruthy();

        pitch.willAnswer("denied");
        await press(m.mic_calibrate_start());
        await press(m.mic_calibrate_cancel());
        // The wizard is closed, so this one is the panel's own.
        expect(button(m.mic_calibrate_start())).not.toBeNull();
        expect(screen.getByText(m.mic_denied())).toBeTruthy();
        expect(button(m.mic_listen())).not.toBeNull();
    });

    it("hands the microphone to listening when that is pressed on the wizard's refusal", async () => {
        const pitch = fakePitch("denied");
        mount(pitch);
        await press(m.mic_calibrate_start());
        pitch.willAnswer("listening");
        await press(m.mic_listen());

        expect(screen.getByText(m.mic_listening())).toBeTruthy();
        expect(button(m.mic_calibrate_cancel())).toBeNull();
        expect(button(m.mic_calibrate_start())).not.toBeNull();
    });

    it("ignores the answer of a listening request the wizard overtook", async () => {
        const pitch = fakePitch("denied");
        mount(pitch);
        // No flush in between: the refusal is still on its way when the wizard takes over.
        fireEvent.click(screen.getByRole("button", { name: m.mic_listen() }));
        pitch.willAnswer("listening");
        await press(m.mic_calibrate_start());

        expect(screen.queryByText(m.mic_denied())).toBeNull();
        expect(screen.getByText(m.mic_calibrating())).toBeTruthy();
        expect(screen.getByText(m.mic_calibrate_quiet())).toBeTruthy();
    });
});
