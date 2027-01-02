// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { MicFailure } from "../../core/microphone";
import { m } from "../paraglide/messages.js";

// What to tell the player about a microphone that is not there, in the same words wherever
// it was asked for.
export const MIC_FAILURE_MESSAGE: Record<MicFailure, () => string> = {
    denied: m.mic_denied,
    error: m.mic_error,
    ended: m.mic_ended,
};
