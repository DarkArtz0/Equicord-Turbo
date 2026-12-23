/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { spawnSync } from "child_process";

const args = new Set(process.argv.slice(2));
const shouldInject = args.has("--inject");
const shouldRepair = args.has("--repair");

function run(cmd, cmdArgs) {
    console.log(`\n> ${cmd} ${cmdArgs.join(" ")}`);
    const res = spawnSync(cmd, cmdArgs, {
        stdio: "inherit",
        shell: process.platform === "win32"
    });
    if (res.status !== 0) {
        process.exit(res.status ?? 1);
    }
}

run("git", ["pull", "--ff-only"]);
run("pnpm", ["install", "--frozen-lockfile"]);
run("pnpm", ["build"]);

if (shouldInject) {
    run("pnpm", ["inject"]);
} else if (shouldRepair) {
    run("pnpm", ["repair"]);
}

console.log("\nEquicord-Turbo is up to date. Restart Discord to apply changes.");
