/*
 * Vencord, a Discord client mod
 * Copyright (c) 2024 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { Settings } from "@api/Settings";
import { IpcEvents } from "@shared/IpcEvents";
import { SettingsStore } from "@shared/SettingsStore";
import { mergeDefaults } from "@utils/mergeDefaults";
import { app, ipcMain } from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { rename, unlink, writeFile } from "fs/promises";

import { NATIVE_SETTINGS_FILE, SETTINGS_DIR, SETTINGS_FILE } from "./utils/constants";

mkdirSync(SETTINGS_DIR, { recursive: true });

function readSettings<T = object>(name: string, file: string): Partial<T> {
    try {
        return JSON.parse(readFileSync(file, "utf-8"));
    } catch (err: any) {
        if (err?.code !== "ENOENT")
            console.error(`Failed to read ${name} settings`, err);

        return {};
    }
}

interface PendingWriter {
    name: string;
    file: string;
    getData: () => any;
    timer: NodeJS.Timeout | null;
    writing: boolean;
    dirty: boolean;
    generation: number;
}

const writers: PendingWriter[] = [];

async function runAsyncWrite(writer: PendingWriter) {
    if (writer.writing) {
        writer.dirty = true;
        return;
    }

    writer.writing = true;
    do {
        writer.dirty = false;
        const gen = writer.generation;
        const json = JSON.stringify(writer.getData(), null, 4);
        const tmpFile = `${writer.file}.tmp`;
        try {
            await writeFile(tmpFile, json);
            if (writer.generation !== gen) {
                await unlink(tmpFile).catch(() => { });
                continue;
            }
            try {
                await rename(tmpFile, writer.file);
            } catch {
                if (writer.generation === gen) {
                    await writeFile(writer.file, json);
                }
                await unlink(tmpFile).catch(() => { });
            }
        } catch (e) {
            console.error(`Failed to write ${writer.name} settings`, e);
        }
    } while (writer.dirty);
    writer.writing = false;
}

function createDebouncedWriter(name: string, file: string, getData: () => any) {
    const writer: PendingWriter = {
        name,
        file,
        getData,
        timer: null,
        writing: false,
        dirty: false,
        generation: 0,
    };
    writers.push(writer);

    return () => {
        writer.dirty = true;
        writer.generation++;
        if (writer.timer !== null) {
            clearTimeout(writer.timer);
        }
        writer.timer = setTimeout(() => {
            writer.timer = null;
            void runAsyncWrite(writer);
        }, 150);
    };
}

export function flushPendingSettingsWrites() {
    for (let i = 0; i < writers.length; i++) {
        const writer = writers[i];
        if (writer.timer !== null) {
            clearTimeout(writer.timer);
            writer.timer = null;
        }
        if (writer.dirty || writer.writing) {
            writer.dirty = false;
            writer.generation++;
            try {
                writeFileSync(writer.file, JSON.stringify(writer.getData(), null, 4));
            } catch (e) {
                console.error(`Failed to flush ${writer.name} settings`, e);
            }
        }
    }
}

app.on("before-quit", flushPendingSettingsWrites);
process.on("exit", flushPendingSettingsWrites);

export const RendererSettings = new SettingsStore(readSettings<Settings>("renderer", SETTINGS_FILE));

RendererSettings.addGlobalChangeListener(
    createDebouncedWriter("renderer", SETTINGS_FILE, () => RendererSettings.plain)
);

ipcMain.handle(IpcEvents.GET_SETTINGS_DIR, () => SETTINGS_DIR);
ipcMain.on(IpcEvents.GET_SETTINGS, e => e.returnValue = RendererSettings.plain);

ipcMain.handle(IpcEvents.SET_SETTINGS, (_, data: Settings, pathToNotify?: string) => {
    RendererSettings.setData(data, pathToNotify);
});

export interface NativeSettings {
    plugins: {
        [plugin: string]: {
            [setting: string]: any;
        };
    };
    customCspRules: Record<string, string[]>;
    migratedThemeLinkCsp: boolean;
}

const DefaultNativeSettings: NativeSettings = {
    plugins: {},
    customCspRules: {},
    migratedThemeLinkCsp: false
};

const nativeSettings = readSettings<NativeSettings>("native", NATIVE_SETTINGS_FILE);
mergeDefaults(nativeSettings, DefaultNativeSettings);

export const NativeSettings = new SettingsStore(nativeSettings as NativeSettings);

NativeSettings.addGlobalChangeListener(
    createDebouncedWriter("native", NATIVE_SETTINGS_FILE, () => NativeSettings.plain)
);
