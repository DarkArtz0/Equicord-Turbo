/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { syncTurboCssFromSettings, syncTurboDomFromSettings } from "./state";

export const settings = definePluginSettings({
    diagnostics: {
        type: OptionType.COMPONENT,
        component: DiagnosticsPanel,
    },

    // Rendering & GPU
    asyncImageDecoding: {
        type: OptionType.BOOLEAN,
        description: "Set decoding='async' and lazy loading on chat/embed images to prevent frame drops when scrolling",
        default: true,
        onChange: () => syncTurboDomFromSettings(),
    },
    cssContainment: {
        type: OptionType.BOOLEAN,
        description: "Apply safe CSS layout+style containment to message lists, member lists, and chat containers",
        default: true,
        onChange: () => syncTurboCssFromSettings(),
    },
    pauseAnimationsOnBlur: {
        type: OptionType.BOOLEAN,
        description: "Pause CSS animations and transitions when the Discord window loses focus or is hidden",
        default: true,
        onChange: () => syncTurboCssFromSettings(),
    },
    pauseAnimationsDelayMs: {
        type: OptionType.SLIDER,
        description: "Delay (ms) after losing focus before pausing CSS animations",
        markers: [0, 500, 1500, 3000, 5000, 10000],
        default: 1500,
        stickToMarkers: false,
        disabled() {
            return !this.store.pauseAnimationsOnBlur;
        },
        onChange: () => syncTurboCssFromSettings(),
    },
    disableBackdropBlur: {
        type: OptionType.BOOLEAN,
        description: "Disable expensive GPU backdrop-filter blurs across Discord overlays and modals",
        default: false,
        onChange: () => syncTurboCssFromSettings(),
    },
    disableBoxShadows: {
        type: OptionType.BOOLEAN,
        description: "Disable box-shadow and text-shadow rendering for lower GPU fill-rate",
        default: false,
        onChange: () => syncTurboCssFromSettings(),
    },
    reduceMotionEverywhere: {
        type: OptionType.BOOLEAN,
        description: "Collapse all CSS animations and transitions to near-instant for maximum responsiveness",
        default: false,
        onChange: () => syncTurboCssFromSettings(),
    },
    disableProfileEffects: {
        type: OptionType.BOOLEAN,
        description: "Hide heavy animated profile effects and avatar decorations",
        default: false,
        onChange: () => syncTurboCssFromSettings(),
    },
    disableAnimatedEmojis: {
        type: OptionType.BOOLEAN,
        description: "Serve static snapshots for animated emojis to reduce GIF/WebP decoder CPU usage",
        default: false,
        onChange: () => {
            syncTurboCssFromSettings();
            syncTurboDomFromSettings();
        },
    },

    // Events & Flux Throttling
    blockTelemetryEvents: {
        type: OptionType.BOOLEAN,
        description: "Drop internal TRACK, ANALYTICS_*, and memory telemetry Flux dispatches before store handlers run",
        default: true,
    },
    typingThrottleMode: {
        type: OptionType.SELECT,
        description: "How aggressively to filter incoming TYPING_START events from busy servers",
        options: [
            { label: "Off (Process all typing events)", value: "off" },
            { label: "Other Channels Only (Recommended)", value: "otherChannels", default: true },
            { label: "Throttle All Channels", value: "throttleAll" },
            { label: "Disable All Typing Indicators", value: "disableAll" },
        ],
    },
    typingThrottleMs: {
        type: OptionType.SLIDER,
        description: "Minimum interval (ms) between TYPING_START updates when using 'Throttle All Channels'",
        markers: [500, 1000, 2500, 5000, 10000],
        default: 2500,
        stickToMarkers: false,
        disabled() {
            return this.store.typingThrottleMode !== "throttleAll";
        },
    },
    throttlePresenceUpdates: {
        type: OptionType.BOOLEAN,
        description: "Coalesce bursts of PRESENCE_UPDATES dispatches to reduce store churn in large guilds",
        default: false,
    },
    presenceThrottleMs: {
        type: OptionType.SLIDER,
        description: "Minimum interval (ms) between throttled presence/voice state bursts",
        markers: [500, 1000, 2000, 5000, 10000],
        default: 2000,
        stickToMarkers: false,
        disabled() {
            return !this.store.throttlePresenceUpdates && !this.store.throttleVoiceStateUpdates;
        },
    },
    throttleVoiceStateUpdates: {
        type: OptionType.BOOLEAN,
        description: "Throttle VOICE_STATE_UPDATES for unselected guilds you are not currently connected to",
        default: false,
    },

    // Memory & Idle Management
    trimBackgroundMedia: {
        type: OptionType.BOOLEAN,
        description: "Automatically pause non-RTC background <video> elements after being idle/blurred",
        default: true,
        onChange: () => syncTurboDomFromSettings(),
    },
    idleTrimMinutes: {
        type: OptionType.SLIDER,
        description: "Minutes while blurred/hidden before background media is paused",
        markers: [1, 2, 5, 10, 15, 30],
        default: 5,
        stickToMarkers: false,
        disabled() {
            return !this.store.trimBackgroundMedia;
        },
        onChange: () => syncTurboDomFromSettings(),
    },

    // Electron & Chromium Engine (Desktop only)
    gpuRasterization: {
        type: OptionType.BOOLEAN,
        description: "Enable GPU rasterization, out-of-process rasterization, and hardware video decode flags",
        default: true,
        target: "DESKTOP",
        restartNeeded: true,
    },
    aggressiveGpuFlags: {
        type: OptionType.BOOLEAN,
        description: "Enable experimental zero-copy GPU flags and ignore Chromium GPU blocklist",
        default: false,
        target: "DESKTOP",
        restartNeeded: true,
    },
    disableChromiumTelemetry: {
        type: OptionType.BOOLEAN,
        description: "Pass Chromium flags to disable metrics reporting, breakpad, domain reliability, and pings",
        default: true,
        target: "DESKTOP",
        restartNeeded: true,
    },
    chromiumBackgroundThrottling: {
        type: OptionType.BOOLEAN,
        description: "Allow Chromium to aggressively throttle background timers and occluded renderer windows (may affect background audio/RPC)",
        default: false,
        target: "DESKTOP",
        restartNeeded: true,
    },
    disableSpellchecker: {
        type: OptionType.BOOLEAN,
        description: "Disable Chromium built-in spellchecker dictionary in the renderer process to save RAM",
        default: false,
        target: "DESKTOP",
        restartNeeded: true,
    },
    v8HeapLimitMb: {
        type: OptionType.SELECT,
        description: "Cap V8 old-space JS heap size in the renderer process",
        target: "DESKTOP",
        restartNeeded: true,
        options: [
            { label: "Auto (Chromium default)", value: 0, default: true },
            { label: "2048 MB (Low RAM)", value: 2048 },
            { label: "4096 MB (Balanced)", value: 4096 },
            { label: "8192 MB (High RAM)", value: 8192 },
        ],
    },
});
