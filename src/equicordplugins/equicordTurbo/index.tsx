/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { EquicordDevs } from "@utils/constants";
import definePlugin from "@utils/types";

import { startDomOptimizer, stopDomOptimizer, syncDomOptimizer, trimBackgroundMediaNow } from "./domOptimizer";
import { startFluxThrottle, stopFluxThrottle } from "./fluxThrottle";
import { settings } from "./settings";
import { registerTurboHooks, unregisterTurboHooks } from "./state";
import { startTurboCss, stopTurboCss, syncTurboCss } from "./turboCss";

export default definePlugin({
    name: "EquicordTurbo",
    description: "Customizable extreme performance engine with CSS containment, focus animation pausing, DOM image optimization, Flux throttling, and Chromium engine tuning",
    authors: [EquicordDevs.DarkArtz0],
    enabledByDefault: true,
    tags: ["Utility", "Customisation", "Developers"],
    searchTerms: ["performance", "fps", "ram", "memory", "lag", "boost", "speed", "turbo", "optimize"],

    settings,

    start() {
        registerTurboHooks({
            syncCss: syncTurboCss,
            syncDom: syncDomOptimizer,
            trimNow: trimBackgroundMediaNow,
        });
        startTurboCss();
        startDomOptimizer();
        startFluxThrottle();
    },

    stop() {
        stopFluxThrottle();
        stopDomOptimizer();
        stopTurboCss();
        unregisterTurboHooks();
    },
});
