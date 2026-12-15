/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export const turboPluginStats = {
    eventsDropped: 0,
    eventsAllowed: 0,
    imagesOptimized: 0,
    mediaTrimmed: 0,
    lastTrimAt: 0,
    active: false,
};

let cssSyncHook: (() => void) | null = null;
let domSyncHook: (() => void) | null = null;
let trimHook: (() => number) | null = null;

export function registerTurboHooks(hooks: {
    syncCss: () => void;
    syncDom: () => void;
    trimNow: () => number;
}) {
    cssSyncHook = hooks.syncCss;
    domSyncHook = hooks.syncDom;
    trimHook = hooks.trimNow;
}

export function unregisterTurboHooks() {
    cssSyncHook = null;
    domSyncHook = null;
    trimHook = null;
}

export function syncTurboCssFromSettings() {
    cssSyncHook?.();
}

export function syncTurboDomFromSettings() {
    domSyncHook?.();
}

export function syncAllTurboFromSettings() {
    cssSyncHook?.();
    domSyncHook?.();
}

export function triggerManualMemoryTrim(): number {
    return trimHook ? trimHook() : 0;
}
