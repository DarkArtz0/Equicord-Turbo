/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Settings } from "@api/Settings";
import { Button } from "@components/Button";
import { Card } from "@components/Card";
import { Flex } from "@components/Flex";
import { Heading } from "@components/Heading";
import { Margins } from "@components/margins";
import { Paragraph } from "@components/Paragraph";
import { Span } from "@components/Span";
import { showToast, useEffect, useState } from "@webpack/common";
import { patches, turboMatchStats } from "@webpack/patcher";

import { syncAllTurboFromSettings, triggerManualMemoryTrim, turboPluginStats } from "./state";

export const BALANCED_PRESET = {
    asyncImageDecoding: true,
    cssContainment: true,
    pauseAnimationsOnBlur: true,
    pauseAnimationsDelayMs: 1500,
    disableBackdropBlur: false,
    disableBoxShadows: false,
    reduceMotionEverywhere: false,
    disableProfileEffects: false,
    disableAnimatedEmojis: false,
    blockTelemetryEvents: true,
    typingThrottleMode: "otherChannels",
    typingThrottleMs: 2500,
    throttlePresenceUpdates: false,
    presenceThrottleMs: 2000,
    throttleVoiceStateUpdates: false,
    trimBackgroundMedia: true,
    idleTrimMinutes: 5,
    gpuRasterization: true,
    aggressiveGpuFlags: false,
    disableChromiumTelemetry: true,
    chromiumBackgroundThrottling: false,
    disableSpellchecker: false,
    v8HeapLimitMb: 0,
} as const;

const LOW_MEMORY_PRESET = {
    ...BALANCED_PRESET,
    pauseAnimationsDelayMs: 500,
    disableProfileEffects: true,
    disableAnimatedEmojis: true,
    idleTrimMinutes: 2,
    chromiumBackgroundThrottling: true,
    disableSpellchecker: true,
    v8HeapLimitMb: 2048,
} as const;

const ULTRA_EXTREME_PRESET = {
    ...LOW_MEMORY_PRESET,
    pauseAnimationsDelayMs: 0,
    disableBackdropBlur: true,
    disableBoxShadows: true,
    reduceMotionEverywhere: true,
    typingThrottleMode: "disableAll",
    throttlePresenceUpdates: true,
    throttleVoiceStateUpdates: true,
    idleTrimMinutes: 1,
    aggressiveGpuFlags: true,
    v8HeapLimitMb: 0,
} as const;

interface LiveMetrics {
    fps: number;
    heapUsedMb: number | null;
    heapLimitMb: number | null;
    domNodes: number;
    modulesScanned: number;
    prefilterSkipPct: string;
    modulesPatched: number;
    patchesApplied: number;
    batchedEvals: number;
    totalPatchMs: string;
    pendingPatches: number;
    eventsDropped: number;
    eventsAllowed: number;
    imagesOptimized: number;
    mediaTrimmed: number;
}

function readMetrics(fps: number): LiveMetrics {
    const mem = (performance as any).memory;
    const heapUsedMb = mem?.usedJSHeapSize ? Math.round(mem.usedJSHeapSize / (1024 * 1024)) : null;
    const heapLimitMb = mem?.jsHeapSizeLimit ? Math.round(mem.jsHeapSizeLimit / (1024 * 1024)) : null;
    const { modulesScanned, prefilterSkips, modulesPatched, patchesApplied, batchedEvals, totalPatchMs } = turboMatchStats;
    const skipPct = modulesScanned > 0 ? ((prefilterSkips / modulesScanned) * 100).toFixed(1) : "0.0";

    return {
        fps,
        heapUsedMb,
        heapLimitMb,
        domNodes: document.getElementsByTagName("*").length,
        modulesScanned,
        prefilterSkipPct: skipPct,
        modulesPatched,
        patchesApplied,
        batchedEvals,
        totalPatchMs: totalPatchMs.toFixed(1),
        pendingPatches: patches.length,
        eventsDropped: turboPluginStats.eventsDropped,
        eventsAllowed: turboPluginStats.eventsAllowed,
        imagesOptimized: turboPluginStats.imagesOptimized,
        mediaTrimmed: turboPluginStats.mediaTrimmed,
    };
}

function applyPreset(label: string, values: Record<string, any>) {
    const pluginSettings = (Settings.plugins.EquicordTurbo ??= { enabled: true });
    for (const [k, v] of Object.entries(values)) {
        pluginSettings[k] = v;
    }
    syncAllTurboFromSettings();
    showToast({ text: `Applied ${label} preset (restart Discord if desktop flags changed)`, variant: "success", position: "bottom" });
}

export function DiagnosticsPanel() {
    const [metrics, setMetrics] = useState<LiveMetrics>(() => readMetrics(60));

    useEffect(() => {
        let frames = 0;
        let lastFpsAt = performance.now();
        let currentFps = 60;
        let rafId = 0;

        const tick = (now: number) => {
            frames++;
            const elapsed = now - lastFpsAt;
            if (elapsed >= 500) {
                currentFps = Math.round((frames * 1000) / elapsed);
                frames = 0;
                lastFpsAt = now;
                setMetrics(readMetrics(currentFps));
            }
            rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(rafId);
    }, []);

    return (
        <Card className={Margins.bottom16}>
            <Heading tag="h4" className={Margins.bottom8}>Equicord-Turbo Live Diagnostics & Presets</Heading>
            <Paragraph color="text-subtle" className={Margins.bottom8}>
                Real-time telemetry from the compiled webpack patch engine, DOM optimizer, and Flux dispatcher.
                Telemetry polling runs only while this settings panel is open.
            </Paragraph>

            <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                gap: "8px",
                marginBottom: "12px",
            }}>
                <div>
                    <Span size="xs" color="text-subtle">Live FPS / DOM Nodes</Span>
                    <div><Span size="md" weight="semibold">{metrics.fps} FPS · {metrics.domNodes.toLocaleString()} nodes</Span></div>
                </div>
                <div>
                    <Span size="xs" color="text-subtle">JS Heap Usage</Span>
                    <div>
                        <Span size="md" weight="semibold">
                            {metrics.heapUsedMb !== null ? `${metrics.heapUsedMb} MB / ${metrics.heapLimitMb} MB` : "Unavailable"}
                        </Span>
                    </div>
                </div>
                <div>
                    <Span size="xs" color="text-subtle">Webpack Prefilter Skip Rate</Span>
                    <div><Span size="md" weight="semibold">{metrics.prefilterSkipPct}% ({metrics.modulesScanned.toLocaleString()} scanned)</Span></div>
                </div>
                <div>
                    <Span size="xs" color="text-subtle">Patches & Batched Evals</Span>
                    <div><Span size="md" weight="semibold">{metrics.patchesApplied} applied · {metrics.batchedEvals} evals saved ({metrics.totalPatchMs} ms)</Span></div>
                </div>
                <div>
                    <Span size="xs" color="text-subtle">Flux Events Filtered</Span>
                    <div><Span size="md" weight="semibold">{metrics.eventsDropped.toLocaleString()} dropped / {metrics.eventsAllowed.toLocaleString()} passed</Span></div>
                </div>
                <div>
                    <Span size="xs" color="text-subtle">DOM & Media Optimizer</Span>
                    <div><Span size="md" weight="semibold">{metrics.imagesOptimized.toLocaleString()} imgs · {metrics.mediaTrimmed} media paused</Span></div>
                </div>
            </div>

            <Flex gap="8px" style={{ flexWrap: "wrap" }}>
                <Button
                    size="small"
                    variant="primary"
                    onClick={() => {
                        const paused = triggerManualMemoryTrim();
                        setMetrics(readMetrics(metrics.fps));
                        showToast({ text: `Memory trim complete (${paused} background media paused)`, variant: "success", position: "bottom" });
                    }}
                >
                    Trim Memory Now
                </Button>
                <Button
                    size="small"
                    variant="secondary"
                    onClick={() => applyPreset("Balanced", BALANCED_PRESET)}
                >
                    Balanced (Default)
                </Button>
                <Button
                    size="small"
                    variant="secondary"
                    onClick={() => applyPreset("Low Memory", LOW_MEMORY_PRESET)}
                >
                    Low Memory
                </Button>
                <Button
                    size="small"
                    variant="dangerSecondary"
                    onClick={() => applyPreset("Ultra Extreme", ULTRA_EXTREME_PRESET)}
                >
                    Ultra Extreme
                </Button>
                <Button
                    size="small"
                    variant="secondary"
                    onClick={() => applyPreset("Default", BALANCED_PRESET)}
                >
                    Reset Defaults
                </Button>
            </Flex>
        </Card>
    );
}
