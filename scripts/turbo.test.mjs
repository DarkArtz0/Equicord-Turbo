/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { transformSync } from "esbuild";

function loadModule(path, extra = "", extraMocks = {}) {
    const source = readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
    const { code } = transformSync(source + extra, { loader: "tsx", format: "cjs", jsx: "transform" });
    const mod = { exports: {} };
    const mocks = {
        "./settings": { settings: { store: { cssContainment: true } } },
        "./state": { turboPluginStats: { imagesOptimized: 0 } },
        "@utils/Logger": { Logger: class {} },
        "@webpack": { findComponentByCodeLazy: () => null },
        "@components/ErrorBoundary": { wrap: component => component },
        "@components/ServerListItem": {},
        ...extraMocks,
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

test("fluxThrottle never drops self, unknown-user, DM, or selected-channel VOICE_STATE_UPDATES", () => {
    let currentUserId = undefined;
    const selectedGuildId = "guild-selected";
    let selectedVoiceChannelId = undefined;
    const myVoiceState = undefined;
    const stats = { active: false, eventsDropped: 0, eventsAllowed: 0 };
    const interceptors = [];

    const { interceptor, startFluxThrottle, stopFluxThrottle } = loadModule(
        "equicordplugins/equicordTurbo/fluxThrottle.ts",
        "\nexport { interceptor };",
        {
            "./settings": { settings: { store: { throttleVoiceStateUpdates: true, presenceThrottleMs: 10000 } } },
            "./state": { turboPluginStats: stats },
            "@webpack/common": {
                FluxDispatcher: {
                    _interceptors: interceptors,
                    addInterceptor: fn => interceptors.push(fn),
                },
                SelectedChannelStore: {
                    getChannelId: () => "text-1",
                    getVoiceChannelId: () => selectedVoiceChannelId,
                },
                SelectedGuildStore: {
                    getGuildId: () => selectedGuildId,
                },
                UserStore: {
                    getCurrentUser: () => (currentUserId ? { id: currentUserId } : undefined),
                },
                VoiceStateStore: {
                    getVoiceStateForUser: () => myVoiceState,
                },
            },
        }
    );

    startFluxThrottle();

    assert.equal(interceptor({ type: "VOICE_STATE_UPDATES", voiceStates: [{ userId: "other-1", guildId: "guild-other", channelId: "vc-9" }] }), false);
    assert.equal(interceptor({ type: "VOICE_STATE_UPDATES", voiceStates: [{ userId: "other-2", guildId: "guild-other", channelId: "vc-9" }] }), false);

    currentUserId = "me";
    assert.equal(interceptor({ type: "VOICE_STATE_UPDATES", voiceStates: [{ userId: "other-1", guildId: "guild-other", channelId: "vc-9" }] }), false);
    assert.equal(interceptor({ type: "VOICE_STATE_UPDATES", voiceStates: [{ userId: "other-2", guildId: "guild-other", channelId: "vc-9" }] }), true);

    assert.equal(interceptor({ type: "VOICE_STATE_UPDATES", voiceStates: [{ userId: "me", guildId: "guild-other", channelId: "vc-9" }] }), false);
    assert.equal(interceptor({ type: "VOICE_STATE_UPDATES", voiceStates: [{ userId: "other-3", channelId: "dm-1" }] }), false);

    selectedVoiceChannelId = "vc-target";
    assert.equal(interceptor({ type: "VOICE_STATE_UPDATES", voiceStates: [{ userId: "other-4", guildId: "guild-other", channelId: "vc-target" }] }), false);

    stopFluxThrottle();
});
