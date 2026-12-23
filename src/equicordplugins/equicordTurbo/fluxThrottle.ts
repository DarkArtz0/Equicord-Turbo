/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { FluxDispatcher, SelectedChannelStore, SelectedGuildStore, UserStore, VoiceStateStore } from "@webpack/common";

import { settings } from "./settings";
import { turboPluginStats } from "./state";

let active = false;
let lastPresenceAt = 0;
let lastVoiceAt = 0;
const typingLastSeen = new Map<string, number>();

function dropAction(): true {
    turboPluginStats.eventsDropped++;
    return true;
}

function passAction(): false {
    turboPluginStats.eventsAllowed++;
    return false;
}

function interceptor(action: any): boolean {
    if (!active || !action || typeof action.type !== "string") return false;

    const { type } = action;
    const cfg = settings.store;

    if (
        cfg.blockTelemetryEvents &&
        (type === "TRACK" || type === "CLIENT_PERFORMANCE_MEMORY" || type.startsWith("ANALYTICS_"))
    ) {
        action.resolve?.();
        return dropAction();
    }

    if (type === "TYPING_START" && cfg.typingThrottleMode !== "off") {
        const mode = cfg.typingThrottleMode;
        if (mode === "disableAll") {
            return dropAction();
        }

        const currentChannelId = SelectedChannelStore?.getChannelId?.();
        if (action.channelId && currentChannelId && action.channelId !== currentChannelId) {
            return dropAction();
        }

        if (mode === "throttleAll") {
            const key = `${action.channelId ?? ""}:${action.userId ?? ""}`;
            const now = Date.now();
            const minInterval = Math.max(100, Number(cfg.typingThrottleMs) || 2500);
            const prev = typingLastSeen.get(key);
            if (prev !== undefined && now - prev < minInterval) {
                return dropAction();
            }
            if (typingLastSeen.size > 512) {
                typingLastSeen.clear();
            }
            typingLastSeen.set(key, now);
        }
    }

    if (type === "PRESENCE_UPDATES" && cfg.throttlePresenceUpdates) {
        const now = Date.now();
        const minInterval = Math.max(100, Number(cfg.presenceThrottleMs) || 2000);
        if (now - lastPresenceAt < minInterval) {
            return dropAction();
        }
        lastPresenceAt = now;
    }

    if (type === "VOICE_STATE_UPDATES" && cfg.throttleVoiceStateUpdates && Array.isArray(action.voiceStates)) {
        const selectedGuildId = SelectedGuildStore?.getGuildId?.();
        const currentUserId = UserStore?.getCurrentUser?.()?.id;
        const myVoiceGuildId = currentUserId ? VoiceStateStore?.getVoiceStateForUser?.(currentUserId)?.guildId : undefined;

        let touchesActiveGuild = false;
        for (let i = 0; i < action.voiceStates.length; i++) {
            const vs = action.voiceStates[i];
            if (vs?.guildId && (vs.guildId === selectedGuildId || vs.guildId === myVoiceGuildId)) {
                touchesActiveGuild = true;
                break;
            }
        }

        if (!touchesActiveGuild) {
            const now = Date.now();
            const minInterval = Math.max(100, Number(cfg.presenceThrottleMs) || 2000);
            if (now - lastVoiceAt < minInterval) {
                return dropAction();
            }
            lastVoiceAt = now;
        }
    }

    return passAction();
}

export function startFluxThrottle() {
    if (active) return;
    active = true;
    turboPluginStats.active = true;

    const list = FluxDispatcher._interceptors;
    if (!Array.isArray(list) || !list.includes(interceptor)) {
        FluxDispatcher.addInterceptor(interceptor);
    }
}

export function stopFluxThrottle() {
    active = false;
    turboPluginStats.active = false;
    typingLastSeen.clear();

    const list = FluxDispatcher._interceptors;
    if (Array.isArray(list)) {
        const idx = list.indexOf(interceptor);
        if (idx !== -1) list.splice(idx, 1);
    }
}
