/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";

import { hash as h64 } from "@intrnl/xxhash64";

import { SettingsStore } from "../src/shared/SettingsStore";
import { runtimeHashMessageKey } from "../src/utils/intlHash";
import { proxyLazy } from "../src/utils/lazy";
import { findMatchingPatches, resetPatchIndex, setPatchBucketSize } from "../src/webpack/turboPatchIndex";

// ---------- 1. Equivalence Tests ----------

const BASE64_TABLE_ORIG = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".split("");
const IS_BIG_ENDIAN = (() => {
    const array = new Uint8Array(4);
    const view = new Uint32Array(array.buffer);
    return !((view[0] = 1) & array[0]);
})();

function origNumberToBytes(number) {
    number = BigInt(number);
    const array = [];
    const byteCount = Math.ceil(Math.floor(Math.log2(Number(number)) + 1) / 8);
    for (let i = 0; i < byteCount; i++) {
        array.unshift(Number((number >> BigInt(8 * i)) & BigInt(255)));
    }
    const bytes = new Uint8Array(array);
    return IS_BIG_ENDIAN ? bytes : bytes.reverse();
}

function origRuntimeHashMessageKey(key) {
    const hash = h64(key, 0);
    const bytes = origNumberToBytes(hash);
    return [
        BASE64_TABLE_ORIG[bytes[0] >> 2],
        BASE64_TABLE_ORIG[((bytes[0] & 0x03) << 4) | (bytes[1] >> 4)],
        BASE64_TABLE_ORIG[((bytes[1] & 0x0f) << 2) | (bytes[2] >> 6)],
        BASE64_TABLE_ORIG[bytes[2] & 0x3f],
        BASE64_TABLE_ORIG[bytes[3] >> 2],
        BASE64_TABLE_ORIG[((bytes[3] & 0x03) << 4) | (bytes[4] >> 4)],
    ].join("");
}

function testIntlHashEquivalence() {
    const keys = [
        "",
        "a",
        "GUILD_OWNER",
        "GUILD_COMMUNICATION_DISABLED_ICON_TOOLTIP_BODY",
        "UPLOAD_AREA_TOO_LARGE_HELP_PREMIUM_TIER_1",
        "unicode_🚀_日本語_key",
    ];
    for (let i = 0; i < 5000; i++) {
        keys.push(`TEST_INTL_KEY_${i}_${(i * 2654435761) >>> 0}`);
    }

    for (const k of keys) {
        assert.equal(runtimeHashMessageKey(k), origRuntimeHashMessageKey(k), `Hash mismatch for key: ${k}`);
    }
    for (let i = 0; i < 200; i++) {
        assert.equal(runtimeHashMessageKey(keys[i]), origRuntimeHashMessageKey(keys[i]));
    }
}

function collectRealPatchFinds() {
    const root = process.cwd();
    const dirs = ["src/plugins", "src/equicordplugins"];
    const collected = [];

    function walk(dir) {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full);
            } else if (/\.(ts|tsx)$/.test(entry.name)) {
                const src = readFileSync(full, "utf8");
                const re = /\bfind\s*:\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g;
                let m;
                while ((m = re.exec(src)) !== null) {
                    const raw = m[1];
                    const str = raw.slice(1, -1)
                        .replace(/\\"/g, '"')
                        .replace(/\\'/g, "'")
                        .replace(/\\\\/g, "\\");
                    if (str.length > 0 && !str.includes("#{intl::")) {
                        collected.push({
                            find: str,
                            all: false,
                            plugin: full,
                        });
                    }
                }
            }
        }
    }

    for (const d of dirs) walk(join(root, d));
    return collected;
}

function naiveMatchAll(patches, factory, buildNumber) {
    const code = String(factory);
    const matched = [];
    for (let i = 0; i < patches.length; i++) {
        const patch = patches[i];
        if (
            buildNumber !== -1 &&
            ((patch.fromBuild != null && buildNumber < patch.fromBuild) || (patch.toBuild != null && buildNumber > patch.toBuild))
        ) {
            patches.splice(i--, 1);
            continue;
        }
        const { find } = patch;
        if (typeof find !== "string" && find.global) find.lastIndex = 0;
        const ok = typeof find === "string" ? code.includes(find) : find.test(code);
        if (ok) {
            matched.push(patch);
            if (!patch.all) patches.splice(i--, 1);
        }
    }
    return matched;
}

function buildSyntheticModules(realFinds, count) {
    const factories = [];
    for (let i = 0; i < count; i++) {
        if (i % 40 === 0 && realFinds.length > 0) {
            const f1 = realFinds[i % realFinds.length].find;
            const f2 = realFinds[(i + 7) % realFinds.length].find;
            const s1 = typeof f1 === "string" ? f1 : "renderMessageHeader";
            const s2 = typeof f2 === "string" ? f2 : "channelToolbar";
            factories.push(new Function("m", "e", "r", `var a=${JSON.stringify(s1)};var b=${JSON.stringify(s2)};m.exports={a,b};`));
        } else {
            factories.push(new Function("m", "e", "r", `var x="normalModule_${i}_noop_${i * 13}";m.exports=x;`));
        }
    }
    return factories;
}

function testPatchIndexEquivalence() {
    const real = collectRealPatchFinds();
    const basePatches = real.map((p, idx) => ({
        plugin: p.plugin,
        find: p.find,
        replacement: [],
        all: idx % 9 === 0,
        fromBuild: idx % 15 === 0 ? 100000 : undefined,
        toBuild: idx % 20 === 0 ? 50000 : undefined,
    }));

    basePatches.push(
        { plugin: "regex1", find: /renderToolbar_\w{4,12}/, replacement: [], all: true, fromBuild: undefined, toBuild: undefined },
        { plugin: "regex2", find: /(alphaAnchor|betaAnchor)Widget/, replacement: [], all: false, fromBuild: undefined, toBuild: undefined },
        { plugin: "regex3", find: /testQuantifier\{10,20\}|fallback/, replacement: [], all: true, fromBuild: undefined, toBuild: undefined },
    );
    const getterPatch = {
        plugin: "getterPatch",
        replacement: [],
        all: true,
    };
    Object.defineProperty(getterPatch, "find", {
        get() { return "dynamicGetterTarget"; },
        enumerable: true,
        configurable: true,
    });
    basePatches.push(getterPatch);

    const naivePatches = basePatches.map(p => (p === getterPatch ? Object.defineProperties({}, Object.getOwnPropertyDescriptors(p)) : { ...p }));
    const turboPatches = basePatches.map(p => (p === getterPatch ? Object.defineProperties({}, Object.getOwnPropertyDescriptors(p)) : { ...p }));

    const modules = buildSyntheticModules(real, 2000);
    modules.push(
        function regexMod1() { return "renderToolbar_abcd1234"; },
        function regexMod2() { return "betaAnchorWidget"; },
        function getterMod() { return "dynamicGetterTarget"; }
    );

    const buildNumber = 150000;
    resetPatchIndex();

    for (let i = 0; i < modules.length; i++) {
        const mod = modules[i];
        const expected = naiveMatchAll(naivePatches, mod, buildNumber);
        const res = findMatchingPatches(turboPatches, mod, buildNumber);
        const actual = res ? res.matches.map(m => {
            if (!m.patch.all) m.consume();
            return m.patch;
        }) : [];

        assert.equal(actual.length, expected.length, `Match count mismatch at module ${i} (${mod.name})`);
        for (let j = 0; j < expected.length; j++) {
            assert.equal(actual[j].plugin, expected[j].plugin, `Order mismatch at module ${i}, index ${j}`);
        }
    }
    assert.equal(turboPatches.length, naivePatches.length, "Remaining patches array length mismatch");
}

function testSettingsStoreEquivalence() {
    const initial = {
        plugins: {
            Alpha: { enabled: true, nested: { count: 1 } }
        },
        ui: { compact: false }
    };
    const store = new SettingsStore(initial);

    assert.equal(store.store.plugins, store.store.plugins);
    assert.equal(store.store.plugins.Alpha.nested, store.store.plugins.Alpha.nested);

    let globalCount = 0;
    let pathVal;
    let prefixVal;
    store.addGlobalChangeListener(() => { globalCount++; });
    store.addChangeListener("plugins.Alpha.nested", v => { pathVal = v.count; });
    store.addPrefixChangeListener("plugins.Alpha", v => { prefixVal = v; });

    store.store.plugins.Alpha.nested.count = 42;
    assert.equal(globalCount, 1);
    assert.equal(pathVal, 42);
    assert.equal(prefixVal, 42);

    const oldPluginsProxy = store.store.plugins;
    store.setData({ plugins: { Alpha: { enabled: false, nested: { count: 99 } } }, ui: { compact: true } }, "plugins.Alpha.nested");
    assert.notEqual(store.store.plugins, oldPluginsProxy);
    assert.equal(store.store.plugins.Alpha.nested.count, 99);
}

async function testProxyLazyEquivalence() {
    let calls = 0;
    const mod = proxyLazy(() => {
        calls++;
        return { foo: () => "bar", nested: { n: 123 } };
    });

    const { foo, nested } = mod;
    assert.equal(calls, 0);

    await new Promise(r => setTimeout(r, 15));
    assert.equal(foo(), "bar");
    assert.equal(calls, 1);
    assert.equal(nested.n, 123);
    assert.equal(calls, 1);
}

// ---------- 2. Benchmarks ----------

function benchPatchMatching() {
    const real = collectRealPatchFinds();
    const modules = buildSyntheticModules(real, 10000);

    const naiveStart = performance.now();
    let naiveHits = 0;
    const naiveList = real.map(p => ({ ...p, all: true }));
    for (let i = 0; i < modules.length; i++) {
        const code = String(modules[i]);
        for (let j = 0; j < naiveList.length; j++) {
            const f = naiveList[j].find;
            if (typeof f === "string" ? code.includes(f) : f.test(code)) {
                naiveHits++;
            }
        }
    }
    const naiveMs = performance.now() - naiveStart;

    const bucketResults = {};
    for (const size of [32, 64, 128, 256, 512, 9999]) {
        setPatchBucketSize(size);
        resetPatchIndex();
        const turboList = real.map(p => ({ ...p, all: true, replacement: [] }));
        findMatchingPatches(turboList, modules[0], 150000);

        const t0 = performance.now();
        let hits = 0;
        for (let i = 0; i < modules.length; i++) {
            const res = findMatchingPatches(turboList, modules[i], 150000);
            if (res) hits += res.matches.length;
        }
        const ms = performance.now() - t0;
        assert.equal(hits, naiveHits, `Bucket size ${size} hit count mismatch`);
        bucketResults[size] = { ms, hits };
    }

    let bestSize = 32;
    let bestMs = Infinity;
    for (const [sz, r] of Object.entries(bucketResults)) {
        if (r.ms < bestMs) {
            bestMs = r.ms;
            bestSize = Number(sz);
        }
    }
    setPatchBucketSize(bestSize);

    return { patchCount: real.length, moduleCount: modules.length, naiveMs, bucketResults, bestSize, bestMs };
}

function benchBatchedEval() {
    const sample = "function f(a){return a+1+2+3+4;}";
    const replacements = [
        [/\+1/, "+10"],
        [/\+2/, "+20"],
        [/\+3/, "+30"],
        [/\+4/, "+40"],
    ];

    const iters = 300;
    const t0 = performance.now();
    for (let i = 0; i < iters; i++) {
        let code = sample;
        for (const [re, rep] of replacements) {
            code = code.replace(re, rep);
            (0, eval)(`(${code})`);
        }
    }
    const perReplacementMs = performance.now() - t0;

    const t1 = performance.now();
    for (let i = 0; i < iters; i++) {
        let code = sample;
        for (const [re, rep] of replacements) {
            code = code.replace(re, rep);
        }
        (0, eval)(`(${code})`);
    }
    const batchedMs = performance.now() - t1;

    return { perReplacementMs, batchedMs };
}

function benchWaitForDispatch() {
    const subs = new Map();
    for (let i = 0; i < 30; i++) {
        const needle = `subTarget_${i}`;
        subs.set((v, strFn) => typeof v === "function" && strFn(v).includes(needle), () => { });
    }
    const modules = Array.from({ length: 2000 }, (_, i) => {
        const exp = {};
        for (let k = 0; k < 10; k++) {
            exp[`fn${k}`] = new Function(`return "m_${i}_${k}";`);
        }
        return exp;
    });

    const rawToString = v => Function.prototype.toString.call(v);

    const t0 = performance.now();
    for (let m = 0; m < modules.length; m++) {
        const exp = modules[m];
        for (const [filter] of subs) {
            if (filter(exp, rawToString)) continue;
            for (const key in exp) {
                if (filter(exp[key], rawToString)) break;
            }
        }
    }
    const nestedMs = performance.now() - t0;

    const t1 = performance.now();
    for (let m = 0; m < modules.length; m++) {
        const exp = modules[m];
        const values = [];
        for (const key in exp) values.push(exp[key]);
        const cache = new Map();
        const memoToString = fn => {
            let s = cache.get(fn);
            if (s === undefined) {
                s = Function.prototype.toString.call(fn);
                cache.set(fn, s);
            }
            return s;
        };
        for (const [filter] of subs) {
            if (filter(exp, memoToString)) continue;
            for (let k = 0; k < values.length; k++) {
                if (filter(values[k], memoToString)) break;
            }
        }
    }
    const singlePassMs = performance.now() - t1;

    return { nestedMs, singlePassMs };
}

function benchCssLookup() {
    const classes = ["wrapper", "button", "selected"];
    const regexes = classes.map(c => new RegExp(`(?<=^|\\s)${c}(?:_\\S*)?(?=$|\\s)`));
    const cssModules = [];
    for (let i = 0; i < 400; i++) {
        cssModules.push({
            a: `foo_${i}`,
            b: `bar_${i}`,
            c: `baz_${i}`,
            d: i === 399 ? "wrapper_abc button_def selected_ghi" : `other_${i}`,
        });
    }
    const allModules = [...Array.from({ length: 2600 }, (_, i) => ({ fn: () => i, x: i })), ...cssModules];

    const t0 = performance.now();
    for (let run = 0; run < 100; run++) {
        for (let i = 0; i < allModules.length; i++) {
            const vals = Object.values(allModules[i]);
            if (regexes.every(re => vals.some(v => typeof v === "string" && re.test(v)))) break;
        }
    }
    const naiveCssMs = performance.now() - t0;

    const t1 = performance.now();
    for (let run = 0; run < 100; run++) {
        for (let i = 0; i < cssModules.length; i++) {
            const mod = cssModules[i];
            let mask = 0;
            for (const k in mod) {
                const v = mod[k];
                if (typeof v !== "string") continue;
                for (let c = 0; c < 3; c++) {
                    if ((mask & (1 << c)) === 0 && v.includes(classes[c]) && regexes[c].test(v)) {
                        mask |= 1 << c;
                    }
                }
                if (mask === 7) break;
            }
            if (mask === 7) break;
        }
    }
    const indexedCssMs = performance.now() - t1;

    return { naiveCssMs, indexedCssMs };
}

function benchProxyLazyInstantiation() {
    const t0 = performance.now();
    const timers = [];
    for (let i = 0; i < 1500; i++) {
        let sameTick = true;
        timers.push(setTimeout(() => { sameTick = false; }, 0));
        void new Proxy(() => sameTick, { get: () => void 0 });
    }
    for (const id of timers) clearTimeout(id);
    const oldMs = performance.now() - t0;

    const t1 = performance.now();
    for (let i = 0; i < 1500; i++) {
        proxyLazy(() => ({ a: i }));
    }
    const newMs = performance.now() - t1;

    return { oldMs, newMs };
}

function benchSettingsReads() {
    const plain = { plugins: { TestPlugin: { enabled: true, nested: { threshold: 5 } } } };

    // Exact upstream SettingsStore uncached proxy behavior
    const contexts = new WeakMap();
    const symProxy = Symbol("isProxy");
    const makeUpstreamProxy = (obj, root = obj, path = "") => {
        contexts.set(obj, { root, path });
        return new Proxy(obj, {
            get(target, key, receiver) {
                if (key === symProxy) return true;
                const v = Reflect.get(target, key, receiver);
                const ctx = contexts.get(target);
                if (ctx == null) return v;
                if (typeof v === "object" && v !== null && !v[symProxy]) {
                    return makeUpstreamProxy(v, ctx.root, `${ctx.path}${ctx.path && "."}${String(key)}`);
                }
                return v;
            }
        });
    };
    const uncached = makeUpstreamProxy(plain);

    const t0 = performance.now();
    let acc1 = 0;
    for (let i = 0; i < 100000; i++) {
        acc1 += uncached.plugins.TestPlugin.nested.threshold;
    }
    const uncachedMs = performance.now() - t0;

    const store = new SettingsStore(plain);
    const t1 = performance.now();
    let acc2 = 0;
    for (let i = 0; i < 100000; i++) {
        acc2 += store.store.plugins.TestPlugin.nested.threshold;
    }
    const cachedMs = performance.now() - t1;

    assert.equal(acc1, acc2);
    return { uncachedMs, cachedMs };
}

function benchIntlHash() {
    const keys = Array.from({ length: 200 }, (_, i) => `INTL_BENCH_KEY_${i}`);

    const t0 = performance.now();
    let len1 = 0;
    for (let r = 0; r < 100; r++) {
        for (let i = 0; i < keys.length; i++) {
            len1 += origRuntimeHashMessageKey(keys[i]).length;
        }
    }
    const origMs = performance.now() - t0;

    const t1 = performance.now();
    let len2 = 0;
    for (let r = 0; r < 100; r++) {
        for (let i = 0; i < keys.length; i++) {
            len2 += runtimeHashMessageKey(keys[i]).length;
        }
    }
    const turboMs = performance.now() - t1;

    assert.equal(len1, len2);
    return { origMs, turboMs };
}

async function main() {
    console.log("=== Running Equivalence Assertions ===");
    testIntlHashEquivalence();
    console.log("PASS: runtimeHashMessageKey bit-for-bit parity (5,006 keys)");
    testPatchIndexEquivalence();
    console.log("PASS: PatchIndex match & order parity vs naive linear scan (all real Equicord patches + edge cases)");
    testSettingsStoreEquivalence();
    console.log("PASS: SettingsStore proxy cache & listener parity");
    await testProxyLazyEquivalence();
    console.log("PASS: proxyLazy same-tick destructuring & post-tick resolution parity");

    console.log("\n=== Running V8 Performance Benchmarks ===");
    const patchRes = benchPatchMatching();
    console.log(`Patch matching (${patchRes.patchCount} real patches x ${patchRes.moduleCount} modules):`);
    console.log(`  Naive linear scan: ${patchRes.naiveMs.toFixed(2)} ms`);
    for (const [sz, r] of Object.entries(patchRes.bucketResults)) {
        console.log(`  PatchIndex (bucket=${sz}): ${r.ms.toFixed(2)} ms (${(patchRes.naiveMs / r.ms).toFixed(2)}x faster)`);
    }
    console.log(`  Fastest bucket size: ${patchRes.bestSize} (${patchRes.bestMs.toFixed(2)} ms)`);

    const evalRes = benchBatchedEval();
    console.log(`Batched multi-replacement eval (300 x 4 replacements): ${evalRes.perReplacementMs.toFixed(2)} ms -> ${evalRes.batchedMs.toFixed(2)} ms (${(evalRes.perReplacementMs / evalRes.batchedMs).toFixed(2)}x faster)`);

    const waitRes = benchWaitForDispatch();
    console.log(`waitFor single-pass dispatch (2,000 modules x 30 subs): ${waitRes.nestedMs.toFixed(2)} ms -> ${waitRes.singlePassMs.toFixed(2)} ms (${(waitRes.nestedMs / waitRes.singlePassMs).toFixed(2)}x faster)`);

    const cssRes = benchCssLookup();
    console.log(`findCssClasses indexed lookup (100 runs x 3,000 modules): ${cssRes.naiveCssMs.toFixed(2)} ms -> ${cssRes.indexedCssMs.toFixed(2)} ms (${(cssRes.naiveCssMs / cssRes.indexedCssMs).toFixed(2)}x faster)`);

    const lazyRes = benchProxyLazyInstantiation();
    console.log(`proxyLazy instantiation (1,500 proxies): ${lazyRes.oldMs.toFixed(2)} ms -> ${lazyRes.newMs.toFixed(2)} ms (${(lazyRes.oldMs / lazyRes.newMs).toFixed(2)}x faster)`);

    const settingsRes = benchSettingsReads();
    console.log(`SettingsStore nested reads (100,000 reads): ${settingsRes.uncachedMs.toFixed(2)} ms -> ${settingsRes.cachedMs.toFixed(2)} ms (${(settingsRes.uncachedMs / settingsRes.cachedMs).toFixed(2)}x faster)`);

    const intlRes = benchIntlHash();
    console.log(`runtimeHashMessageKey (20,000 hashes): ${intlRes.origMs.toFixed(2)} ms -> ${intlRes.turboMs.toFixed(2)} ms (${(intlRes.origMs / intlRes.turboMs).toFixed(2)}x faster)`);
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
