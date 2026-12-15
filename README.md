# [<img src="https://equicord.org/assets/favicon.png" width="40" align="left" alt="Equicord-Turbo">](https://github.com/DarkArtz0/Equicord-Turbo) Equicord-Turbo

[![Tests](https://github.com/DarkArtz0/Equicord-Turbo/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/DarkArtz0/Equicord-Turbo/actions/workflows/test.yml)
[![Release](https://github.com/DarkArtz0/Equicord-Turbo/actions/workflows/build.yml/badge.svg?branch=main)](https://github.com/DarkArtz0/Equicord-Turbo/actions/workflows/build.yml)
[![Upstream Equicord](https://img.shields.io/badge/Upstream-Equicord-5865F2?style=flat)](https://github.com/Equicord/Equicord)

**Equicord-Turbo** is a performance-engineered fork of [Equicord](https://github.com/Equicord/Equicord) (and [Vencord](https://github.com/Vendicated/Vencord)) focused on faster startup, lower memory & GPU usage, zero-overhead UI render hooks, and preserved Standalone & Git autoupdates.

---

## Key Performance Overhauls

### Core Engine & Webpack Patcher (`src/webpack/`, `src/utils/`, `src/shared/`, `src/api/`)
- **Compiled Webpack Patch Index ([`turboPatchIndex.ts`](src/webpack/turboPatchIndex.ts), [`patchWebpack.ts`](src/webpack/patchWebpack.ts))**: Pre-extracts safe multi-pattern anchors and build-number bounds to skip non-matching modules without allocating or scanning regexes, batches multi-replacement module evaluations with automatic one-by-one rollback fallback, unwraps factories via `SYM_UNWRAP_FACTORY`, and memoizes `Function.prototype.toString` inside `waitFor` / `byCode` / `findBulk`.
- **Indexed CSS & Prop Lookups ([`webpack.ts`](src/webpack/webpack.ts))**: Maintains a CSS module index (`registerCssModule`), zero-allocation class matching, specialized 1/2/3-property filters, single-pass `findBulk` extraction, and a cached `libdiscoreGetter`.
- **Hot Path Utilities ([`intlHash.ts`](src/utils/intlHash.ts), [`lazy.ts`](src/utils/lazy.ts), [`SettingsStore.ts`](src/shared/SettingsStore.ts), [`Settings.ts`](src/api/Settings.ts))**: Memoized `runtimeHashMessageKey` with direct little-endian bit extraction, shared-tick `proxyLazy` cleanup, `WeakMap`-cached nested `SettingsStore` proxies with dot-index prefix dispatch, and stabilized `useSettings(paths)` subscriptions.
- **UI Render APIs (`src/api/`)**: Pre-sorted cached lists, memoized `ErrorBoundary.wrap` wrappers, and fast empty early-returns across `Badges`, `ChatButtons`, `HeaderBar`, `MemberListDecorators`, `MessageAccessories`, `MessageDecorations`, `MessagePopover`, `NicknameIcons`, `ProfileCollections`, `ProfileSections`, `ServerList`, `Styles`, and `UserArea`.

### Electron Main Process & Build Pipeline (`src/main/`, `scripts/build/`)
- **Desktop Engine Tuning ([`turboMain.ts`](src/main/turboMain.ts))**: Configures Chromium GPU/rasterization, telemetry suppression, V8 heap limits, background throttling, and spellchecker flags from `EquicordTurbo` settings.
- **Lower Main-Process I/O ([`settings.ts`](src/main/settings.ts), [`ipcMain.ts`](src/main/ipcMain.ts), [`csp/index.ts`](src/main/csp/index.ts), [`persistAfterDiscordUpdates.ts`](src/main/persistAfterDiscordUpdates.ts))**: 150ms debounced atomic `.tmp` settings writes with exit flush, pre-warmed memory cache for `renderer.js`/`renderer.css`, static pre-grouped CSP policies with fast resource-type skipping, and a direct `EventEmitter.emit` wrapper replacing runtime `Proxy` overhead.
- **Lean Standalone Bundles ([`common.mjs`](scripts/build/common.mjs), [`build.mjs`](scripts/build/build.mjs))**: Parallelized multi-target builds, minified `?managed` CSS, tree-shaking with `debugger` stripping, and sourcemap removal in standalone release ASAR packages.

---

## Built-in `EquicordTurbo` Plugin (Customizable)

`EquicordTurbo` (`src/equicordplugins/equicordTurbo/`) is **enabled by default** with safe optimizations active out of the box and opens in **Settings -> Plugins -> EquicordTurbo** with a live telemetry panel (`FPS`, DOM nodes, JS heap, prefilter skip rate, Flux drops) and one-click presets:

- **Presets**: `Balanced (Default)`, `Low Memory`, `Ultra Extreme`, and `Reset Defaults`
- **Rendering & GPU**: `asyncImageDecoding`, `cssContainment`, `pauseAnimationsOnBlur` (+ delay slider), optional `disableBackdropBlur`, `disableBoxShadows`, `reduceMotionEverywhere`, `disableProfileEffects`, `disableAnimatedEmojis`
- **Events & Flux Throttling**: `blockTelemetryEvents`, `typingThrottleMode` (`off`, `otherChannels`, `throttleAll`, `disableAll` + interval), optional `throttlePresenceUpdates` & `throttleVoiceStateUpdates`
- **Memory & Idle**: `trimBackgroundMedia` (+ idle minutes slider) and instant **Trim Memory Now** button
- **Desktop Chromium Flags (Desktop only, restart required)**: `gpuRasterization`, `aggressiveGpuFlags`, `disableChromiumTelemetry`, `chromiumBackgroundThrottling`, `disableSpellchecker`, `v8HeapLimitMb`

---

## Verified Benchmarks & Build Footprint

Measured locally on `main` (`pnpm tsx scripts/benchmarkTurbo.mjs` & `pnpm buildStandalone`):

| Metric | Baseline / Naive | Equicord-Turbo | Speedup / Change |
| --- | ---: | ---: | ---: |
| Webpack patch matching (628 patches x 10k modules) | 321.57 ms | 43.19 ms | **7.45x faster** |
| Batched multi-replacement eval (300 x 4) | 3.25 ms | 1.30 ms | **2.50x faster** |
| `waitFor` single-pass dispatch (2k modules x 30 subs) | 96.97 ms | 46.81 ms | **2.07x faster** |
| `findCssClasses` indexed lookup (100 x 3k modules) | 75.26 ms | 20.09 ms | **3.75x faster** |
| `proxyLazy` instantiation (1,500 proxies) | 3.24 ms | 2.32 ms | **1.40x faster** |
| `SettingsStore` nested reads (100k reads) | 66.46 ms | 39.33 ms | **1.69x faster** |
| `runtimeHashMessageKey` (20k hashes) | 131.04 ms | 1.85 ms | **70.83x faster** |
| `pnpm buildStandalone` wall time | 4.921 s | 2.317 s | **2.12x faster (-52.9%)** |
| `dist/desktop.asar` | 17,733,270 B | 3,879,710 B | **-78.1% (-13.85 MB)** |
| `dist/equibop.asar` | 17,719,635 B | 3,876,302 B | **-78.1% (-13.84 MB)** |

---

## Autoupdates & Upstream Equicord Sync

- **Standalone HTTP & Git Autoupdates Preserved**: `package.json` points update checks and standalone release downloads at [`DarkArtz0/Equicord-Turbo`](https://github.com/DarkArtz0/Equicord-Turbo), with an explicit asset guard in [`src/main/updater/http.ts`](src/main/updater/http.ts).
- **Automated Release Publishing ([`.github/workflows/build.yml`](.github/workflows/build.yml))**: Builds standalone ASARs, extensions, and userscripts on `main` (and `workflow_dispatch` / `workflow_call`) and updates the `latest` release automatically.
- **Daily Upstream Sync ([`.github/workflows/sync-upstream.yml`](.github/workflows/sync-upstream.yml))**: Automatically merges `Equicord/Equicord@main` daily at `06:00 UTC` (or manually), runs `buildStandalone`, `testTsc`, `lint:intl`, `lint:patches`, and `generatePluginJson`, pushes `main` and triggers release publishing on success, or opens/updates an `upstream-sync` issue if a merge conflict needs manual resolution.

## Building & Running Locally

```bash
pnpm install --frozen-lockfile
pnpm buildStandalone
```

Run `node --test scripts/turbo.test.mjs` to check sidebar rendering, plugin toggles, image loading, and patch matching without launching Discord.

To verify equivalence and run the V8 microbenchmarks locally:

```bash
pnpm tsx scripts/benchmarkTurbo.mjs
```

---

## Upstream Equicord

Equicord is a fork of [Vencord](https://github.com/Vendicated/Vencord).

> [!NOTE]
> Equicord is being rewritten for Discord Phoenix and will replace this codebase. Updates are posted first in Equicord's [Discord](https://discord.com/channels/1173279886065029291/1173361092198662164), then on [equicord.org/news](https://equicord.org/news).

![Equicord settings](https://equicord.org/assets/home/settings.webp)

## Features

- [300+ built-in plugins](https://equicord.org/plugins), 200+ of them exclusive to Equicord
- Easy to install with the [Equilotl](https://github.com/Equicord/Equilotl) installer, or use our desktop app [Equibop](https://github.com/Equicord/Equibop)
- In-app changelog that shows newly added plugins
- Browser support through an extension or userscript
- Custom CSS and themes
- Blocks Discord analytics out of the box
- Optional settings sync between devices

## Installing / Uninstalling

Visit [equicord.org/download](https://equicord.org/download)

<details>
<summary>Installing Equicord Devbuild</summary>

Requires [Git](https://git-scm.com/download), [Node.js LTS](https://nodejs.org/) and pnpm. Install pnpm with `npm i -g pnpm`, which may need admin/root and a terminal restart before pnpm is in your PATH.

> [!WARNING]
> Don't run the commands below in an admin/root terminal. It **will** mess up your Discord/Equicord instance and you **will** most likely have to reinstall.

```shell
git clone https://github.com/Equicord/Equicord
cd Equicord
pnpm install --frozen-lockfile
pnpm build
pnpm inject
```

For the web extension, run `pnpm buildWeb`, then install the ZIP from `dist` using your browser's guide for custom extensions, if supported. The Firefox zip requires Firefox Developer Edition.

</details>

## Join our Support/Community Server

[equicord.org/discord](https://equicord.org/discord)

> [!NOTE]
> We do not own discord.gg/equicord. The only official way to join is [equicord.org/discord](https://equicord.org/discord), which redirects to our invite.

## Credits

- [Vencord](https://github.com/Vendicated/Vencord) by [Vendicated](https://github.com/Vendicated)
- [Suncord](https://github.com/verticalsync/Suncord) by [verticalsync](https://github.com/verticalsync), now merged into Equicord

## Star History

<a href="https://star-history.com/#Equicord/Equicord&Timeline">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Equicord/Equicord&type=Timeline&theme=dark&sealed_token=64drv2U7WiV6dQ5VRbOZdxHT3mRzxUzhVvfm5qt1VRpGjVPje0PbObjibX2FYe4zd-h36lCAGZ873gAgb_5_tAzUBixUVbtaLHqy1fNH6PkQP_PqPdKztatlI2s17T9IUFzRyhYynmJ1-H4idFFzEAMN1gRZlVvvmJ71P0LovJPOIqTT7uHIubWcHzxC" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=Equicord/Equicord&type=Timeline&sealed_token=64drv2U7WiV6dQ5VRbOZdxHT3mRzxUzhVvfm5qt1VRpGjVPje0PbObjibX2FYe4zd-h36lCAGZ873gAgb_5_tAzUBixUVbtaLHqy1fNH6PkQP_PqPdKztatlI2s17T9IUFzRyhYynmJ1-H4idFFzEAMN1gRZlVvvmJ71P0LovJPOIqTT7uHIubWcHzxC" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=Equicord/Equicord&type=Timeline&sealed_token=64drv2U7WiV6dQ5VRbOZdxHT3mRzxUzhVvfm5qt1VRpGjVPje0PbObjibX2FYe4zd-h36lCAGZ873gAgb_5_tAzUBixUVbtaLHqy1fNH6PkQP_PqPdKztatlI2s17T9IUFzRyhYynmJ1-H4idFFzEAMN1gRZlVvvmJ71P0LovJPOIqTT7uHIubWcHzxC" />
  </picture>
</a>

## Disclaimer

Discord is a trademark of Discord Inc. and is mentioned solely for descriptive purposes. Mention of Discord does not imply any affiliation with or endorsement by Discord Inc.

Equicord is an independently maintained fork of Vencord. Donations to Vendicated support Vencord and donations to Equicord support Equicord. Existing Vencord donor perks still show in Equicord and are managed by Vendicated.

<details>
<summary>Using Equicord violates Discord's terms of service</summary>

Client modifications are against Discord's Terms of Service.

However, Discord is pretty indifferent about them and there are no known cases of users getting banned for using client mods! So you should generally be fine if you don't use plugins that implement abusive behaviour. But no worries, all built-in plugins are safe to use!

Regardless, if your account is essential to you and getting disabled would be a disaster for you, you should probably not use any client mods (not exclusive to Equicord), just to be safe.

Additionally, make sure not to post screenshots with Equicord in a server where you might get banned for it.

</details>
