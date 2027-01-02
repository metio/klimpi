// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useMemo, useRef, useState } from "react";
import {
    SURFACE_AT_REST,
    type SurfaceOwner,
    type SurfacePart,
    type SurfaceRequest,
    surfaceStep,
} from "../../core/surfaceOwner";
import { useLatest } from "./useLatest";

export type StopOptions = {
    // The notes still sounding are the piece's last, so they are left to ring.
    ringOut: boolean;
};

export type Surface = {
    // Who holds the surface at this moment. Right even before the change has rendered, so
    // a second press or a key landing in between is judged by it.
    read: () => SurfaceOwner;
    // Whether a request would be granted, for a caller with work to do before it takes over.
    admits: (request: SurfaceRequest) => boolean;
    // Take the surface. Whatever held it has stopped once this returns. The claim names
    // the new tenure; null means the request was refused.
    take: (request: SurfaceRequest) => number | null;
    // The study under this claim ran out. True when its run may start.
    begin: (claim: number) => boolean;
    // What was started under this claim is over, or never started.
    end: (claim: number) => void;
    // Stop whatever holds the surface.
    release: (options?: Partial<StopOptions>) => void;
};

// Holds who owns the play surface. core/surfaceOwner decides every change; this keeps the
// result, shows it to React, and carries out the stops a change asks for. The engine of
// the new owner is started by the caller, once the surface is its own.
export function useSurfaceOwner(stop: Record<SurfacePart, (options: StopOptions) => void>): {
    owner: SurfaceOwner;
    surface: Surface;
} {
    const [owner, setOwner] = useState(SURFACE_AT_REST.owner);
    const stateRef = useRef(SURFACE_AT_REST);
    // Read at the moment of a stop, so the hook can be called before the engines exist.
    const stopRef = useLatest(stop);
    const surface = useMemo((): Surface => {
        // The owner changes before anything stops, so whatever a stop sets off already
        // sees who holds the surface next.
        const apply = (request: SurfaceRequest, ringOut = false): boolean => {
            const { state, granted, stops } = surfaceStep(stateRef.current, request);
            stateRef.current = state;
            setOwner(state.owner);
            for (const part of stops) {
                stopRef.current[part]({ ringOut });
            }
            return granted;
        };
        return {
            read: () => stateRef.current.owner,
            admits: (request) => surfaceStep(stateRef.current, request).granted,
            take: (request) => (apply(request) ? stateRef.current.claim : null),
            begin: (claim) => apply({ kind: "begin", claim }),
            end: (claim) => {
                apply({ kind: "end", claim });
            },
            release: ({ ringOut = false } = {}) => {
                apply({ kind: "release" }, ringOut);
            },
        };
    }, []);
    return { owner, surface };
}
