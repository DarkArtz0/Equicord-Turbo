/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { settings } from "./settings";

const STYLE_ID = "equicord-turbo-css";
const PAUSED_CLASS = "vc-turbo-paused";

let styleEl: HTMLStyleElement | null = null;
let blurTimer: ReturnType<typeof setTimeout> | null = null;
let listenersBound = false;
let active = false;

function buildCss(): string {
    const {
        cssContainment,
        pauseAnimationsOnBlur,
        disableBackdropBlur,
        disableBoxShadows,
        reduceMotionEverywhere,
        disableProfileEffects,
        disableAnimatedEmojis,
    } = settings.store;

    let css = "";

    if (cssContainment) {
        css += `
[class*="messagesWrapper_"],
[class*="chatContent_"],
[class*="membersWrap_"],
[class*="sidebar_"],
li[class*="messageListItem_"] {
    contain: layout style;
}
`;
    }

    if (pauseAnimationsOnBlur) {
        css += `
html.${PAUSED_CLASS} *,
html.${PAUSED_CLASS} *::before,
html.${PAUSED_CLASS} *::after {
    animation-play-state: paused !important;
    transition-duration: 0s !important;
}
`;
    }

    if (disableBackdropBlur) {
        css += `
*, *::before, *::after {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
}
`;
    }

    if (disableBoxShadows) {
        css += `
*, *::before, *::after {
    box-shadow: none !important;
    text-shadow: none !important;
}
`;
    }

    if (reduceMotionEverywhere) {
        css += `
*, *::before, *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    scroll-behavior: auto !important;
}
`;
    }

    if (disableProfileEffects) {
        css += `
[class*="profileEffects_"],
[class*="profileEffect_"],
[class*="avatarDecoration_"] {
    display: none !important;
}
`;
    }

    if (disableAnimatedEmojis) {
        css += `
img[class*="emoji"][src*=".gif"],
img[class*="emoji"][src*="animated=true"] {
    animation: none !important;
}
`;
    }

    return css;
}

function clearBlurTimer() {
    if (blurTimer !== null) {
        clearTimeout(blurTimer);
        blurTimer = null;
    }
}

function setPausedState(paused: boolean) {
    document.documentElement?.classList.toggle(PAUSED_CLASS, paused);
}

function scheduleBlurPause() {
    clearBlurTimer();
    if (!active || !settings.store.pauseAnimationsOnBlur) {
        setPausedState(false);
        return;
    }

    const delay = Math.max(0, Number(settings.store.pauseAnimationsDelayMs) || 0);
    if (delay === 0) {
        setPausedState(true);
    } else {
        blurTimer = setTimeout(() => {
            blurTimer = null;
            if (active && settings.store.pauseAnimationsOnBlur && (!document.hasFocus() || document.hidden)) {
                setPausedState(true);
            }
        }, delay);
    }
}

function onBlurOrHide() {
    if (document.hidden || !document.hasFocus()) {
        scheduleBlurPause();
    } else {
        clearBlurTimer();
        setPausedState(false);
    }
}

function onFocusOrShow() {
    if (!document.hidden) {
        clearBlurTimer();
        setPausedState(false);
    }
}

function bindListeners() {
    if (listenersBound) return;
    listenersBound = true;
    window.addEventListener("blur", onBlurOrHide);
    window.addEventListener("focus", onFocusOrShow);
    document.addEventListener("visibilitychange", onBlurOrHide);
}

function unbindListeners() {
    if (!listenersBound) return;
    listenersBound = false;
    window.removeEventListener("blur", onBlurOrHide);
    window.removeEventListener("focus", onFocusOrShow);
    document.removeEventListener("visibilitychange", onBlurOrHide);
}

export function syncTurboCss() {
    if (!active) return;

    const css = buildCss();
    if (!css) {
        styleEl?.remove();
        styleEl = null;
    } else {
        if (!styleEl) {
            styleEl = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
        }
        if (!styleEl) {
            styleEl = document.createElement("style");
            styleEl.id = STYLE_ID;
            (document.head ?? document.documentElement).appendChild(styleEl);
        }
        styleEl.textContent = css;
    }

    if (!settings.store.pauseAnimationsOnBlur) {
        clearBlurTimer();
        setPausedState(false);
    } else if (document.hidden || !document.hasFocus()) {
        scheduleBlurPause();
    }
}

export function startTurboCss() {
    active = true;
    bindListeners();
    syncTurboCss();
}

export function stopTurboCss() {
    active = false;
    clearBlurTimer();
    unbindListeners();
    setPausedState(false);
    styleEl?.remove();
    styleEl = null;
}
