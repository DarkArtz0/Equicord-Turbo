/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { transformSync } from "esbuild";

function loadModule(path, extra = "") {
    const source = readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
    const { code } = transformSync(source + extra, { loader: "tsx", format: "cjs", jsx: "transform" });
    const mod = { exports: {} };
    const mocks = {
        "./settings": { settings: { store: { cssContainment: true } } },
        "./state": { turboPluginStats: { imagesOptimized: 0 } },
        "@utils/Logger": { Logger: class {} },
        "@webpack": { findComponentByCodeLazy: () => null },
        "@components/ErrorBoundary": { wrap: component => component },
        "@components/ServerListItem": {}
    };
    const react = { createElement: (type, props, child) => ({ type, props, child }) };
    new Function("module", "require", "React", code)(mod, id => mocks[id], react);
    return mod.exports;
}

test("server list slots support concatenation, spread and plugin removal", () => {
    const api = loadModule("api/ServerList.tsx");
    const { Above, In, Below } = api.ServerListRenderPosition;
    assert.deepEqual(api.renderAll(In).concat(["guild"]), ["guild"]);
    assert.deepEqual(["home"].concat(api.renderAll(Above)), ["home"]);
    assert.deepEqual([...api.renderAll(Below)], []);
    const button = () => null;
    api.addServerListElement(In, button);
    assert.equal(api.renderAll(In).length, 1);
    api.removeServerListElement(In, button);
    assert.deepEqual(api.renderAll(In), []);
});

test("account panel buttons stay iterable across plugin toggles", () => {
    const api = loadModule("api/UserArea.tsx");
    assert.deepEqual([...api._renderButtons({})], []);
    api.addUserAreaButton("test", () => null);
    assert.equal(api._renderButtons({}).length, 1);
    api.removeUserAreaButton("test");
    assert.deepEqual([...api._renderButtons({})], []);
});

test("nickname icons stay iterable across plugin toggles", () => {
    const api = loadModule("api/NicknameIcons.tsx");
    assert.deepEqual([...api._renderIcons({})], []);
    api.addNicknameIcon("test", () => null);
    assert.equal(api._renderIcons({}).length, 1);
    api.removeNicknameIcon("test");
    assert.deepEqual([...api._renderIcons({})], []);
});

test("plugin matching respects wildcards and escaped characters", () => {
    const { findMatchingPatches } = loadModule("webpack/turboPatchIndex.ts");
    for (const find of [/sidebar.render/, /sidebar\.render/, /sidebar\x2erender/]) {
        for (const code of ["sidebar_render", "sidebar.render", "sidebarXrender", "other"]) {
            const result = findMatchingPatches([{ find }], code, 1);
            assert.equal(Boolean(result), find.test(code), `${find} on ${code}`);
        }
    }
});

test("Turbo leaves sidebar layout and image loading alone", () => {
    const { buildCss } = loadModule("equicordplugins/equicordTurbo/turboCss.ts", "\nexport { buildCss };");
    assert.doesNotMatch(buildCss(), /sidebar/);
    assert.match(buildCss(), /messageListItem/);
    const { optimizeImage } = loadModule("equicordplugins/equicordTurbo/domOptimizer.ts", "\nexport { optimizeImage };");
    const img = { complete: false, dataset: {}, closest: () => null, hasAttribute: () => false };
    optimizeImage(img, true, false);
    assert.equal(img.loading, undefined);
    img.closest = selector => selector === '[id^="chat-messages-"]';
    optimizeImage(img, true, false);
    assert.equal(img.loading, "lazy");
    img.loading = "eager";
    img.hasAttribute = () => true;
    optimizeImage(img, true, false);
    assert.equal(img.loading, "eager");
});
