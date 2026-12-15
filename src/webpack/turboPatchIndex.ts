/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Patch } from "@utils/types";

import type { AnyModuleFactory } from "./types";

export const turboMatchStats = {
    modulesScanned: 0,
    prefilterSkips: 0,
    modulesPatched: 0,
    patchesApplied: 0,
    batchedEvals: 0,
    totalPatchMs: 0,
};

export interface MatchedPatchEntry {
    patch: Patch;
    orderIndex: number;
    consume(): void;
}

export interface PatchMatchResult {
    code: string;
    matches: MatchedPatchEntry[];
}

interface LiteralBucketItem {
    patch: Patch;
    find: string;
    orderIndex: number;
    alive: boolean;
    bucket: LiteralBucket;
}

interface LiteralBucket {
    regex: RegExp | null;
    items: LiteralBucketItem[];
    deadCount: number;
}

interface DynamicPatchEntry {
    patch: Patch;
    orderIndex: number;
    anchor: string | null;
    alive: boolean;
}

const REGEX_META_RE = /[.*+?^${}()|[\]\\]/g;
const SAFE_ANCHOR_CHARS = /^[A-Za-z0-9_,:=/-]$/;

export let PATCH_BUCKET_SIZE = 9999;

export function setPatchBucketSize(size: number) {
    if (size > 0 && size !== PATCH_BUCKET_SIZE) {
        PATCH_BUCKET_SIZE = size;
        indexedPatchesRef = null;
    }
}

function escapeRegExpLiteral(str: string): string {
    return str.replace(REGEX_META_RE, "\\$&");
}

function compileBucketRegex(items: LiteralBucketItem[]): RegExp | null {
    if (items.length === 0) return null;
    const parts: string[] = [];
    for (let i = 0; i < items.length; i++) {
        if (items[i].alive) {
            parts.push(escapeRegExpLiteral(items[i].find));
        }
    }
    return parts.length > 0 ? new RegExp(parts.join("|")) : null;
}

/**
 * Conservatively extracts a mandatory literal substring (length >= 4) from a RegExp source.
 * Returns null if the regex uses ignoreCase, top-level alternation, or has no guaranteed literal run.
 */
export function extractSafeAnchor(regex: RegExp): string | null {
    if (regex.ignoreCase || /\\[xucpPk]/.test(regex.source)) return null;
    const { source } = regex;

    let parenDepth = 0;
    let inCharClass = false;
    let inBraceQuantifier = false;
    let current = "";
    let best = "";

    for (let i = 0; i < source.length; i++) {
        const ch = source[i];

        if (ch === "\\") {
            const next = source[i + 1];
            if (next && parenDepth === 0 && !inCharClass && !inBraceQuantifier && (next === "." || next === "$" || next === "_" || next === "-" || next === "/")) {
                current += next;
            } else {
                if (current.length > best.length) best = current;
                current = "";
            }
            i++;
            continue;
        }

        if (inBraceQuantifier) {
            if (ch === "}") inBraceQuantifier = false;
            continue;
        }

        if (inCharClass) {
            if (ch === "]") inCharClass = false;
            continue;
        }

        if (ch === "[") {
            if (current.length > best.length) best = current;
            current = "";
            inCharClass = true;
            continue;
        }

        if (ch === "(") {
            if (current.length > best.length) best = current;
            current = "";
            parenDepth++;
            continue;
        }

        if (ch === ")") {
            if (current.length > best.length) best = current;
            current = "";
            if (parenDepth > 0) parenDepth--;
            continue;
        }

        if (ch === "|" && parenDepth === 0) {
            return null;
        }

        if (parenDepth === 0) {
            if (ch === "{") {
                if (source.startsWith("{0", i) && current.length > 0) {
                    const trimmed = current.slice(0, -1);
                    if (trimmed.length > best.length) best = trimmed;
                } else if (current.length > best.length) {
                    best = current;
                }
                current = "";
                inBraceQuantifier = true;
                continue;
            }

            if (ch === "?" || ch === "*") {
                // Previous literal char may be repeated 0 times, so drop it from mandatory run
                if (current.length > 0) {
                    const trimmed = current.slice(0, -1);
                    if (trimmed.length > best.length) best = trimmed;
                }
                current = "";
                continue;
            }

            if (SAFE_ANCHOR_CHARS.test(ch)) {
                current += ch;
                continue;
            }
        }

        if (current.length > best.length) best = current;
        current = "";
    }

    if (current.length > best.length) best = current;
    return best.length >= 4 ? best : null;
}

let indexedPatchesRef: Patch[] | null = null;
let indexedLength = -1;
let prunedForBuild = -1;
let buckets: LiteralBucket[] = [];
let dynamicEntries: DynamicPatchEntry[] = [];
let dynamicDeadCount = 0;

function pruneIneligibleByBuild(patches: Patch[], buildNumber: number) {
    if (buildNumber === -1) return;
    for (let i = patches.length - 1; i >= 0; i--) {
        const patch = patches[i];
        if (
            (patch.fromBuild != null && buildNumber < patch.fromBuild) ||
            (patch.toBuild != null && buildNumber > patch.toBuild)
        ) {
            patches.splice(i, 1);
        }
    }
    prunedForBuild = buildNumber;
}

function rebuildIndex(patches: Patch[], buildNumber: number) {
    if (buildNumber !== -1) {
        pruneIneligibleByBuild(patches, buildNumber);
    }

    buckets = [];
    dynamicEntries = [];
    dynamicDeadCount = 0;

    let currentBucketItems: LiteralBucketItem[] = [];
    let currentBucket: LiteralBucket = {
        regex: null,
        items: currentBucketItems,
        deadCount: 0,
    };

    const flushBucket = () => {
        if (currentBucketItems.length > 0) {
            currentBucket.regex = compileBucketRegex(currentBucketItems);
            buckets.push(currentBucket);
            currentBucketItems = [];
            currentBucket = {
                regex: null,
                items: currentBucketItems,
                deadCount: 0,
            };
        }
    };

    for (let i = 0; i < patches.length; i++) {
        const patch = patches[i];
        const desc = Object.getOwnPropertyDescriptor(patch, "find");

        if (desc?.get == null && typeof patch.find === "string" && patch.find.length > 0) {
            const item: LiteralBucketItem = {
                patch,
                find: patch.find,
                orderIndex: i,
                alive: true,
                bucket: currentBucket,
            };
            currentBucketItems.push(item);

            if (currentBucketItems.length >= PATCH_BUCKET_SIZE) {
                flushBucket();
            }
        } else {
            let anchor: string | null = null;
            if (desc?.get == null && patch.find instanceof RegExp) {
                anchor = extractSafeAnchor(patch.find);
            }
            dynamicEntries.push({
                patch,
                orderIndex: i,
                anchor,
                alive: true,
            });
        }
    }

    flushBucket();

    indexedPatchesRef = patches;
    indexedLength = patches.length;
}

function removeFromPatchesArray(patches: Patch[], patch: Patch) {
    const idx = patches.indexOf(patch);
    if (idx !== -1) {
        patches.splice(idx, 1);
        indexedLength = patches.length;
    }
}

export function resetPatchIndex() {
    indexedPatchesRef = null;
    indexedLength = -1;
    prunedForBuild = -1;
    buckets = [];
    dynamicEntries = [];
    dynamicDeadCount = 0;
}

/**
 * Matches a module factory against all registered patches using a compiled multi-pattern prefilter.
 * Returns null immediately (zero array allocations) when no patch matches.
 */
export function findMatchingPatches(
    patches: Patch[],
    originalFactory: AnyModuleFactory,
    buildNumber: number
): PatchMatchResult | null {
    if (patches.length === 0) return null;

    if (
        indexedPatchesRef !== patches ||
        patches.length !== indexedLength ||
        (buildNumber !== -1 && prunedForBuild !== buildNumber)
    ) {
        rebuildIndex(patches, buildNumber);
        if (patches.length === 0) return null;
    }

    turboMatchStats.modulesScanned++;

    const code = String(originalFactory);
    let matches: MatchedPatchEntry[] | null = null;

    for (let b = 0; b < buckets.length; b++) {
        const bucket = buckets[b];
        const { regex } = bucket;
        if (regex === null || !regex.test(code)) continue;

        const { items } = bucket;
        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (!item.alive) continue;
            if (code.includes(item.find)) {
                (matches ??= []).push({
                    patch: item.patch,
                    orderIndex: item.orderIndex,
                    consume() {
                        if (!item.alive) return;
                        item.alive = false;
                        bucket.deadCount++;
                        removeFromPatchesArray(patches, item.patch);
                        if (bucket.deadCount >= bucket.items.length) {
                            bucket.regex = null;
                        } else if (bucket.deadCount >= 24) {
                            bucket.items = bucket.items.filter(x => x.alive);
                            bucket.deadCount = 0;
                            bucket.regex = compileBucketRegex(bucket.items);
                        }
                    },
                });
            }
        }
    }

    for (let i = 0; i < dynamicEntries.length; i++) {
        const entry = dynamicEntries[i];
        if (!entry.alive) continue;
        if (entry.anchor !== null && !code.includes(entry.anchor)) continue;

        const { find } = entry.patch;
        if (typeof find !== "string" && find.global) find.lastIndex = 0;
        const matched = typeof find === "string" ? code.includes(find) : find.test(code);
        if (matched) {
            (matches ??= []).push({
                patch: entry.patch,
                orderIndex: entry.orderIndex,
                consume() {
                    if (!entry.alive) return;
                    entry.alive = false;
                    dynamicDeadCount++;
                    removeFromPatchesArray(patches, entry.patch);
                    if (dynamicDeadCount >= 16) {
                        dynamicEntries = dynamicEntries.filter(x => x.alive);
                        dynamicDeadCount = 0;
                    }
                },
            });
        }
    }

    if (matches === null) {
        turboMatchStats.prefilterSkips++;
        return null;
    }

    if (matches.length > 1) {
        matches.sort((a, b) => a.orderIndex - b.orderIndex);
    }

    turboMatchStats.modulesPatched++;
    return { code, matches };
}
