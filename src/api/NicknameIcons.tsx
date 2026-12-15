/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import ErrorBoundary from "@components/ErrorBoundary";
import { Logger } from "@utils/Logger";
import { ReactNode } from "react";

export interface NicknameIconProps {
    userId: string;
}

export type NicknameIconFactory = (props: NicknameIconProps) => ReactNode | Promise<ReactNode>;

export interface NicknameIcon {
    priority: number;
    factory: NicknameIconFactory;
}

type NicknameIconEntry = [string, NicknameIcon];

const nicknameIcons = new Map<string, NicknameIcon>();
const logger = new Logger("NicknameIcons");
let sortedNicknameIcons: NicknameIconEntry[] = [];

function rebuildSortedNicknameIcons() {
    sortedNicknameIcons = Array.from(nicknameIcons).sort((a, b) => b[1].priority - a[1].priority);
}

export function addNicknameIcon(id: string, factory: NicknameIconFactory, priority = 0) {
    nicknameIcons.set(id, {
        priority,
        factory: ErrorBoundary.wrap(factory, { noop: true, onError: error => logger.error(`Failed to render ${id}`, error) })
    });
    rebuildSortedNicknameIcons();
    return nicknameIcons;
}

export function removeNicknameIcon(id: string) {
    const deleted = nicknameIcons.delete(id);
    if (deleted) rebuildSortedNicknameIcons();
    return deleted;
}

export function _renderIcons(props: NicknameIconProps) {
    if (sortedNicknameIcons.length === 0) return null;

    return sortedNicknameIcons.map(([id, { factory: NicknameIcon }]) => <NicknameIcon key={id} {...props} />);
}
