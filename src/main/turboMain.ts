/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { app, BrowserWindowConstructorOptions } from "electron";

import { RendererSettings } from "./settings";

export interface TurboDesktopConfig {
    enabled?: boolean;
    gpuRasterization?: boolean;
    aggressiveGpuFlags?: boolean;
    disableChromiumTelemetry?: boolean;
    chromiumBackgroundThrottling?: boolean;
    disableSpellchecker?: boolean;
    v8HeapLimitMb?: number;
}

const DEFAULT_TURBO_CONFIG: Required<TurboDesktopConfig> = {
    enabled: true,
    gpuRasterization: true,
    aggressiveGpuFlags: false,
    disableChromiumTelemetry: true,
    chromiumBackgroundThrottling: false,
    disableSpellchecker: false,
    v8HeapLimitMb: 0,
};

function getTurboConfig(): Required<TurboDesktopConfig> {
    const raw = (RendererSettings.plain as any)?.plugins?.EquicordTurbo as TurboDesktopConfig | undefined;
    if (!raw) return DEFAULT_TURBO_CONFIG;

    return {
        enabled: raw.enabled !== false,
        gpuRasterization: raw.gpuRasterization ?? DEFAULT_TURBO_CONFIG.gpuRasterization,
        aggressiveGpuFlags: raw.aggressiveGpuFlags ?? DEFAULT_TURBO_CONFIG.aggressiveGpuFlags,
        disableChromiumTelemetry: raw.disableChromiumTelemetry ?? DEFAULT_TURBO_CONFIG.disableChromiumTelemetry,
        chromiumBackgroundThrottling: raw.chromiumBackgroundThrottling ?? DEFAULT_TURBO_CONFIG.chromiumBackgroundThrottling,
        disableSpellchecker: raw.disableSpellchecker ?? DEFAULT_TURBO_CONFIG.disableSpellchecker,
        v8HeapLimitMb: raw.v8HeapLimitMb ?? DEFAULT_TURBO_CONFIG.v8HeapLimitMb,
    };
}

export function applyTurboChromiumFlags() {
    const cfg = getTurboConfig();
    if (!cfg.enabled) return;

    if (cfg.gpuRasterization) {
        app.commandLine.appendSwitch("enable-gpu-rasterization");
        app.commandLine.appendSwitch("enable-oop-rasterization");
        app.commandLine.appendSwitch("enable-accelerated-video-decode");
    }

    if (cfg.aggressiveGpuFlags) {
        app.commandLine.appendSwitch("ignore-gpu-blocklist");
        app.commandLine.appendSwitch("enable-zero-copy");
        app.commandLine.appendSwitch("enable-gpu-memory-buffer-video-frames");
    }

    if (cfg.disableChromiumTelemetry) {
        app.commandLine.appendSwitch("disable-metrics");
        app.commandLine.appendSwitch("disable-metrics-reporting");
        app.commandLine.appendSwitch("disable-breakpad");
        app.commandLine.appendSwitch("disable-domain-reliability");
        app.commandLine.appendSwitch("no-pings");
    }

    const heapMb = Number(cfg.v8HeapLimitMb);
    if (Number.isFinite(heapMb) && heapMb > 0) {
        const existing = app.commandLine.getSwitchValue("js-flags");
        const heapFlag = `--max-old-space-size=${Math.floor(heapMb)}`;
        if (!existing.includes("--max-old-space-size")) {
            app.commandLine.appendSwitch("js-flags", existing ? `${existing} ${heapFlag}` : heapFlag);
        }
    }
}

export function shouldDisableBackgroundOptimization(): boolean {
    const cfg = getTurboConfig();
    if (cfg.enabled && cfg.chromiumBackgroundThrottling) {
        return false;
    }
    return RendererSettings.store.disableBackgroundOptimization !== false;
}

export function applyTurboWindowOptions(options: BrowserWindowConstructorOptions) {
    const cfg = getTurboConfig();
    if (!cfg.enabled || !options.webPreferences) return;

    if (cfg.chromiumBackgroundThrottling) {
        options.webPreferences.backgroundThrottling = true;
    }

    if (cfg.disableSpellchecker) {
        options.webPreferences.spellcheck = false;
    }
}
