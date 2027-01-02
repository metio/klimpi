// @vitest-environment jsdom
// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it, vi } from "vitest";
import { fakeScheduler } from "../testing/fakeScheduler";
import { classifyMicError, micPitch } from "./micPitch";

describe("classifyMicError", () => {
    it("reads a refused permission prompt as denied", () => {
        expect(classifyMicError(new DOMException("Permission denied", "NotAllowedError"))).toBe(
            "denied",
        );
    });

    it("reads every other getUserMedia failure as an error", () => {
        expect(
            classifyMicError(new DOMException("Requested device not found", "NotFoundError")),
        ).toBe("error");
        expect(classifyMicError(new DOMException("Device in use", "NotReadableError"))).toBe(
            "error",
        );
    });

    it("reads a non-DOMException rejection as an error", () => {
        expect(classifyMicError(new Error("NotAllowedError"))).toBe("error");
        expect(classifyMicError("NotAllowedError")).toBe("error");
        expect(classifyMicError(undefined)).toBe("error");
    });
});

describe("micPitch", () => {
    it("reports unsupported where the browser exposes no capture device", () => {
        expect(micPitch(fakeScheduler()).supported()).toBe(false);
    });

    // stop() before start() is the teardown a component runs on unmount whether
    // or not the mic ever opened.
    it("stops idempotently without ever having started", () => {
        const input = micPitch(fakeScheduler());

        expect(() => {
            input.stop();
            input.stop();
        }).not.toThrow();
    });

    it("leaves no frame pending when a mic that never opened is stopped", () => {
        const scheduler = fakeScheduler();
        micPitch(scheduler).stop();

        expect(scheduler.pending().frames).toBe(0);
    });
});

// A microphone jsdom does not have: getUserMedia hands back a stream whose
// tracks record their own stop(), and the analyser fills each frame with a
// steady tone. Enough of the platform to run the sampling loop for real —
// only the capture and the FFT are stand-ins; the detector and the tracker
// are the shipped ones.
function stubMic(hz: number, sampleRate = 48_000) {
    // Each stream gets a track of its own, as the browser grants them: an
    // EventTarget, so a test ends one by dispatching the browser's own event.
    const tracks: (EventTarget & { stop: ReturnType<typeof vi.fn> })[] = [];
    const grantTrack = () => {
        const track = Object.assign(new EventTarget(), { stop: vi.fn() });
        tracks.push(track);
        return track;
    };
    const closed = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", {
        mediaDevices: {
            getUserMedia: vi.fn(async () => {
                const track = grantTrack();
                return { getTracks: () => [track] };
            }),
        },
    });
    vi.stubGlobal(
        "AudioContext",
        class {
            sampleRate = sampleRate;
            close = closed;
            createMediaStreamSource() {
                return { connect: () => {} };
            }
            createAnalyser() {
                return {
                    fftSize: 0,
                    connect: () => {},
                    getFloatTimeDomainData(frame: Float32Array) {
                        for (let i = 0; i < frame.length; i++) {
                            frame[i] = Math.sin((2 * Math.PI * hz * i) / sampleRate) * 0.5;
                        }
                    },
                };
            }
        },
    );
    return {
        trackAt: (index: number) => tracks[index]!,
        endTrack: (index: number) => tracks[index]!.dispatchEvent(new Event("ended")),
        closed,
    };
}

describe("micPitch's sampling loop", () => {
    it("samples once per frame the scheduler grants, and keeps asking for the next", async () => {
        const scheduler = fakeScheduler();
        const samples: number[] = [];
        const input = micPitch(scheduler);

        stubMic(440);
        await input.start(() => {}, { onSample: ({ rms }) => samples.push(rms) });

        // One frame is queued and nothing has been read until it runs.
        expect(scheduler.pending().frames).toBe(1);
        expect(samples).toHaveLength(0);

        scheduler.runFrames();
        expect(samples).toHaveLength(1);
        // A tone at half amplitude: the loop read the analyser, not silence.
        expect(samples[0]).toBeGreaterThan(0.1);
        // The tick queued the next frame rather than ending the loop.
        expect(scheduler.pending().frames).toBe(1);

        scheduler.runFrames();
        expect(samples).toHaveLength(2);

        input.stop();
    });

    it("releases the mic and its frame on stop, so no indicator lingers", async () => {
        const scheduler = fakeScheduler();
        const input = micPitch(scheduler);
        const { trackAt, closed } = stubMic(440);

        await input.start(() => {});
        scheduler.runFrames();
        input.stop();

        expect(scheduler.pending().frames).toBe(0);
        expect(trackAt(0).stop).toHaveBeenCalled();
        expect(closed).toHaveBeenCalled();
    });

    it("hands the player's refusal back as denied, leaving nothing scheduled", async () => {
        const scheduler = fakeScheduler();
        vi.stubGlobal("navigator", {
            mediaDevices: {
                getUserMedia: vi
                    .fn()
                    .mockRejectedValue(new DOMException("Permission denied", "NotAllowedError")),
            },
        });

        expect(await micPitch(scheduler).start(() => {})).toBe("denied");
        expect(scheduler.pending().frames).toBe(0);
    });
});

describe("a capture that ends by itself", () => {
    it("releases everything, lets the held note go, and says so once", async () => {
        const scheduler = fakeScheduler();
        const input = micPitch(scheduler);
        const { trackAt, endTrack, closed } = stubMic(440);
        const told: string[] = [];
        await input.start((event) => told.push(event.kind), {
            onEnded: () => told.push(`ended with ${scheduler.pending().frames} frames`),
        });
        // Enough frames of a steady tone for the tracker to settle on a note.
        for (let i = 0; i < 10; i++) {
            scheduler.runFrames();
        }
        expect(told).toEqual(["on"]);

        endTrack(0);
        endTrack(0);

        // The release comes first, so whoever hears of the end finds nothing still held.
        expect(told).toEqual(["on", "off", "ended with 0 frames"]);
        expect(trackAt(0).stop).toHaveBeenCalled();
        expect(closed).toHaveBeenCalledTimes(1);
    });

    it("says nothing about a track that ends after stop()", async () => {
        const input = micPitch(fakeScheduler());
        const { endTrack } = stubMic(440);
        const onEnded = vi.fn();
        await input.start(() => {}, { onEnded });
        input.stop();
        endTrack(0);
        expect(onEnded).not.toHaveBeenCalled();
    });

    it("says nothing about an older track, and leaves the newer capture running", async () => {
        const scheduler = fakeScheduler();
        const input = micPitch(scheduler);
        const { trackAt, endTrack } = stubMic(440);
        const older = vi.fn();
        const newer = vi.fn();
        await input.start(() => {}, { onEnded: older });
        await input.start(() => {}, { onEnded: newer });

        endTrack(0);

        expect(older).not.toHaveBeenCalled();
        expect(newer).not.toHaveBeenCalled();
        expect(trackAt(1).stop).not.toHaveBeenCalled();
        expect(scheduler.pending().frames).toBe(1);
        input.stop();
    });
});

describe("a start called off before the device arrives", () => {
    // The player closes the panel, or navigates away, while the browser is still asking.
    // stop() has nothing to tear down at that moment — stream, context and frame handle
    // are all still null — so without a signal to the pending request the permission,
    // once granted, was adopted anyway: microphone open and sampling running after they
    // had said stop.
    // Every request gets its own pending promise and its own track, so a test that starts
    // twice can settle both — capturing only the latest resolver leaves the first request
    // hanging forever, which reads as a timeout rather than as the bug under test.
    const pendingPermission = () => {
        const waiting: ((stream: MediaStream) => void)[] = [];
        const tracks: MediaStreamTrack[] = [];
        const getUserMedia = vi.fn(
            () =>
                new Promise<MediaStream>((resolve) => {
                    waiting.push(resolve);
                }),
        );
        vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
        const grant = () => {
            for (const resolve of waiting.splice(0)) {
                const track = {
                    stop: vi.fn(),
                    addEventListener: () => {},
                    kind: "audio",
                } as unknown as MediaStreamTrack;
                tracks.push(track);
                resolve({ getTracks: () => [track] } as unknown as MediaStream);
            }
        };
        return { grant, trackAt: (index: number) => tracks[index]! };
    };
    // An audio graph the adopt path can be built on, so a start that is granted the device
    // really ends up listening rather than failing for want of an AudioContext.
    const stubAudioContext = () =>
        vi.stubGlobal(
            "AudioContext",
            class {
                sampleRate = 48_000;
                resume = () => Promise.resolve();
                close = () => Promise.resolve();
                createMediaStreamSource = () => ({ connect: () => {} });
                createAnalyser = () => ({
                    fftSize: 2048,
                    getFloatTimeDomainData: () => {},
                    connect: () => {},
                });
            },
        );

    it("releases the microphone instead of adopting it", async () => {
        // The adopt path has to be able to SUCCEED for this to mean anything: without an
        // AudioContext it throws, the error handler calls stop(), and the track is
        // released for a reason that has nothing to do with the fix. This test passed
        // against the unfixed adapter until the stub below was added.
        stubAudioContext();
        const { grant, trackAt } = pendingPermission();
        const pitch = micPitch(fakeScheduler());
        const started = pitch.start(() => {});
        pitch.stop();
        grant();
        await started;
        expect(trackAt(0).stop).toHaveBeenCalled();
    });

    it("says it is idle, not that it is listening", async () => {
        const { grant } = pendingPermission();
        const pitch = micPitch(fakeScheduler());
        const started = pitch.start(() => {});
        pitch.stop();
        grant();
        // "listening" would claim a microphone that has been released.
        expect(await started).toBe("idle");
    });

    it("still says listening when a newer start took over", async () => {
        // A supersede is the other reason a pending request finds itself unwanted, and it
        // wants the opposite answer: somebody IS listening, just not this call. Whose
        // microphone it is, the caller knows from which of its starts is the newest.
        stubAudioContext();
        const { grant, trackAt } = pendingPermission();
        const pitch = micPitch(fakeScheduler());
        const first = pitch.start(() => {});
        const second = pitch.start(() => {});
        grant();
        expect(await first).toBe("listening");
        expect(await second).toBe("listening");
        expect(trackAt(0).stop).toHaveBeenCalled();
    });

    it("reports the newer start's refusal, not listening, when the newer one is refused", async () => {
        // The older request is granted after the newer one was refused. It releases its own
        // track, so nobody holds the microphone, and "listening" from either would be untrue.
        const settle: { resolve: (s: MediaStream) => void; reject: (e: unknown) => void }[] = [];
        const getUserMedia = vi.fn(
            () =>
                new Promise<MediaStream>((resolve, reject) => {
                    settle.push({ resolve, reject });
                }),
        );
        vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
        const track = { stop: vi.fn() };
        const pitch = micPitch(fakeScheduler());
        const first = pitch.start(() => {});
        const second = pitch.start(() => {});
        settle[1]!.reject(new DOMException("no", "NotAllowedError"));
        expect(await second).toBe("denied");
        settle[0]!.resolve({ getTracks: () => [track] } as unknown as MediaStream);
        expect(await first).toBe("denied");
        expect(track.stop).toHaveBeenCalled();
    });

    it("reports the newer start's error when that one was granted but could not listen", async () => {
        // No AudioContext: the newer start gets the device, fails to build its graph and
        // releases the microphone again, so the older one must not report idle or listening.
        vi.stubGlobal("AudioContext", undefined);
        const { grant } = pendingPermission();
        const pitch = micPitch(fakeScheduler());
        const first = pitch.start(() => {});
        const second = pitch.start(() => {});
        grant();
        expect(await second).toBe("error");
        expect(await first).toBe("error");
    });

    it("reports idle when the newer start was refused and then stopped", async () => {
        const settle: { resolve: (s: MediaStream) => void; reject: (e: unknown) => void }[] = [];
        vi.stubGlobal("navigator", {
            mediaDevices: {
                getUserMedia: () =>
                    new Promise<MediaStream>((resolve, reject) => {
                        settle.push({ resolve, reject });
                    }),
            },
        });
        const pitch = micPitch(fakeScheduler());
        const first = pitch.start(() => {});
        const second = pitch.start(() => {});
        settle[1]!.reject(new DOMException("busy", "NotReadableError"));
        expect(await second).toBe("error");
        pitch.stop();
        settle[0]!.resolve({ getTracks: () => [{ stop: () => {} }] } as unknown as MediaStream);
        expect(await first).toBe("idle");
    });
});
