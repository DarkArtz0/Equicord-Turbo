/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { settings } from "./settings";
import { turboPluginStats } from "./state";

let observer: MutationObserver | null = null;
let rafId: number | null = null;
let idleTrimTimer: ReturnType<typeof setTimeout> | null = null;
let listenersBound = false;
let active = false;

const pendingNodes: Node[] = [];

function toStaticEmojiUrl(src: string): string | null {
    if (src.includes("animated=true")) {
        return src.replace("animated=true", "animated=false");
    }
    if (/\/emojis\/\d+\.gif\b/i.test(src)) {
        return src.replace(/\.gif(\?|$)/i, ".png$1");
    }
    return null;
}

function optimizeImage(img: HTMLImageElement, asyncDecoding: boolean, freezeAnimatedEmojis: boolean) {
    let changed = false;

    if (asyncDecoding && !img.complete && img.closest('[id^="chat-messages-"]')) {
        if (img.decoding !== "async") {
            img.decoding = "async";
            changed = true;
        }
        if (!img.hasAttribute("loading")) {
            img.loading = "lazy";
            changed = true;
        }
    }

    if (freezeAnimatedEmojis) {
        const cls = typeof img.className === "string" ? img.className : "";
        if (cls.includes("emoji") || img.dataset.type === "emoji") {
            const currentSrc = img.getAttribute("src") ?? "";
            const staticUrl = toStaticEmojiUrl(currentSrc);
            if (staticUrl) {
                img.dataset.turboOrigSrc = currentSrc;
                img.setAttribute("src", staticUrl);
                changed = true;
            }
        }
    } else if (img.dataset.turboOrigSrc) {
        img.setAttribute("src", img.dataset.turboOrigSrc);
        delete img.dataset.turboOrigSrc;
    }

    if (changed) {
        turboPluginStats.imagesOptimized++;
    }
}

function optimizeSubtree(root: Node, asyncDecoding: boolean, freezeAnimatedEmojis: boolean) {
    if (root instanceof HTMLImageElement) {
        optimizeImage(root, asyncDecoding, freezeAnimatedEmojis);
        return;
    }

    if (root instanceof Element) {
        const imgs = root.getElementsByTagName("img");
        for (let i = 0; i < imgs.length; i++) {
            optimizeImage(imgs[i], asyncDecoding, freezeAnimatedEmojis);
        }
    }
}

function flushPendingNodes() {
    rafId = null;
    if (!active || pendingNodes.length === 0) {
        pendingNodes.length = 0;
        return;
    }

    const { asyncImageDecoding, disableAnimatedEmojis } = settings.store;
    if (!asyncImageDecoding && !disableAnimatedEmojis) {
        pendingNodes.length = 0;
        return;
    }

    const batch = pendingNodes.splice(0, pendingNodes.length);
    for (let i = 0; i < batch.length; i++) {
        optimizeSubtree(batch[i], asyncImageDecoding, disableAnimatedEmojis);
    }
}

function scheduleFlush() {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(flushPendingNodes);
}

function isRtcOrCallMedia(video: HTMLVideoElement): boolean {
    if (video.srcObject != null) return true;
    return Boolean(video.closest("[class*='voice'], [class*='call'], [class*='stream'], [class*='rtc']"));
}

export function trimBackgroundMediaNow(): number {
    let pausedCount = 0;
    const videos = document.getElementsByTagName("video");

    for (let i = 0; i < videos.length; i++) {
        const video = videos[i];
        if (video.paused || isRtcOrCallMedia(video)) continue;

        try {
            video.pause();
            video.dataset.turboPaused = "1";
            pausedCount++;
        } catch { }
    }

    turboPluginStats.mediaTrimmed += pausedCount;
    turboPluginStats.lastTrimAt = Date.now();
    return pausedCount;
}

function resumeAutoPausedMedia() {
    const videos = document.getElementsByTagName("video");
    for (let i = 0; i < videos.length; i++) {
        const video = videos[i];
        if (video.dataset.turboPaused === "1") {
            delete video.dataset.turboPaused;
            if (video.paused && video.isConnected && !isRtcOrCallMedia(video)) {
                video.play().catch(() => { });
            }
        }
    }
}

function clearIdleTrimTimer() {
    if (idleTrimTimer !== null) {
        clearTimeout(idleTrimTimer);
        idleTrimTimer = null;
    }
}

function onWindowInactive() {
    clearIdleTrimTimer();
    if (!active || !settings.store.trimBackgroundMedia) return;

    const delayMs = Math.max(1, Number(settings.store.idleTrimMinutes) || 5) * 60_000;
    idleTrimTimer = setTimeout(() => {
        idleTrimTimer = null;
        if (active && settings.store.trimBackgroundMedia && (document.hidden || !document.hasFocus())) {
            trimBackgroundMediaNow();
        }
    }, delayMs);
}

function onWindowActive() {
    clearIdleTrimTimer();
    if (!document.hidden) {
        resumeAutoPausedMedia();
    }
}

function onVisibilityChange() {
    if (document.hidden || !document.hasFocus()) {
        onWindowInactive();
    } else {
        onWindowActive();
    }
}

export function syncDomOptimizer() {
    if (!active) return;

    const { asyncImageDecoding, disableAnimatedEmojis, trimBackgroundMedia } = settings.store;
    if (asyncImageDecoding || disableAnimatedEmojis) {
        const imgs = document.images;
        for (let i = 0; i < imgs.length; i++) {
            optimizeImage(imgs[i], asyncImageDecoding, disableAnimatedEmojis);
        }
    } else {
        const imgs = document.images;
        for (let i = 0; i < imgs.length; i++) {
            const img = imgs[i];
            if (img.dataset.turboOrigSrc) {
                img.setAttribute("src", img.dataset.turboOrigSrc);
                delete img.dataset.turboOrigSrc;
            }
        }
    }

    if (!trimBackgroundMedia) {
        clearIdleTrimTimer();
        resumeAutoPausedMedia();
    } else if (document.hidden || !document.hasFocus()) {
        onWindowInactive();
    }
}

export function startDomOptimizer() {
    active = true;

    if (!observer) {
        observer = new MutationObserver(mutations => {
            if (!active) return;
            const { asyncImageDecoding, disableAnimatedEmojis } = settings.store;
            if (!asyncImageDecoding && !disableAnimatedEmojis) return;

            for (let i = 0; i < mutations.length; i++) {
                const { addedNodes } = mutations[i];
                for (let j = 0; j < addedNodes.length; j++) {
                    const node = addedNodes[j];
                    if (node.nodeType === 1) {
                        pendingNodes.push(node);
                    }
                }
            }

            if (pendingNodes.length > 0) {
                scheduleFlush();
            }
        });

        const target = document.body ?? document.documentElement;
        if (target) {
            observer.observe(target, { childList: true, subtree: true });
        }
    }

    if (!listenersBound) {
        listenersBound = true;
        window.addEventListener("blur", onWindowInactive);
        window.addEventListener("focus", onWindowActive);
        document.addEventListener("visibilitychange", onVisibilityChange);
    }

    syncDomOptimizer();
}

export function stopDomOptimizer() {
    active = false;
    clearIdleTrimTimer();
    resumeAutoPausedMedia();

    if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
    }
    pendingNodes.length = 0;

    observer?.disconnect();
    observer = null;

    if (listenersBound) {
        listenersBound = false;
        window.removeEventListener("blur", onWindowInactive);
        window.removeEventListener("focus", onWindowActive);
        document.removeEventListener("visibilitychange", onVisibilityChange);
    }

    const imgs = document.images;
    for (let i = 0; i < imgs.length; i++) {
        const img = imgs[i];
        if (img.dataset.turboOrigSrc) {
            img.setAttribute("src", img.dataset.turboOrigSrc);
            delete img.dataset.turboOrigSrc;
        }
    }
}
