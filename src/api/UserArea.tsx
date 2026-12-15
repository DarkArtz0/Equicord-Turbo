/*
 * Vencord, a Discord client mod
 * Copyright (c) 2025 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import ErrorBoundary from "@components/ErrorBoundary";
import { Logger } from "@utils/Logger";
import { findComponentByCodeLazy } from "@webpack";
import type { ComponentType, MouseEventHandler, ReactNode } from "react";

const PanelButton = findComponentByCodeLazy("tooltipPositionKey", "positionKeyStemOverride") as ComponentType<UserAreaButtonProps>;

export interface UserAreaButtonProps {
    icon: ReactNode;
    tooltipText?: ReactNode;
    onClick?: MouseEventHandler<HTMLDivElement>;
    onContextMenu?: MouseEventHandler<HTMLDivElement>;
    className?: string;
    role?: string;
    "aria-label"?: string;
    "aria-checked"?: boolean;
    disabled?: boolean;
    plated?: boolean;
    redGlow?: boolean;
    orangeGlow?: boolean;
}

export interface UserAreaRenderProps {
    nameplate?: any;
    iconForeground?: string;
    hideTooltips?: boolean;
}

export type UserAreaButtonFactory = (props: UserAreaRenderProps) => ReactNode;

export interface UserAreaButtonData {
    render: UserAreaButtonFactory;
    icon: ComponentType<{ className?: string; }>;
    priority?: number;
}

interface ButtonEntry {
    render: UserAreaButtonFactory;
    priority: number;
}

export const UserAreaButton = PanelButton;

const logger = new Logger("UserArea");

export const buttons = new Map<string, ButtonEntry>();
let sortedButtons: Array<[string, ButtonEntry]> = [];

function rebuildSortedButtons() {
    sortedButtons = Array.from(buttons).sort(([, a], [, b]) => a.priority - b.priority);
}

export function addUserAreaButton(id: string, render: UserAreaButtonFactory, priority = 0) {
    buttons.set(id, { render, priority });
    rebuildSortedButtons();
}

export function removeUserAreaButton(id: string) {
    if (buttons.delete(id)) {
        rebuildSortedButtons();
    }
}

function UserAreaButtons({ props }: { props: UserAreaRenderProps; }) {
    if (sortedButtons.length === 0) return null;

    return (
        <>
            {sortedButtons.map(([id, { render: Button }]) => (
                <ErrorBoundary noop key={id} onError={e => logger.error(`Failed to render ${id}`, e.error)}>
                    <Button {...props} />
                </ErrorBoundary>
            ))}
        </>
    );
}

export function _renderButtons(props: UserAreaRenderProps) {
    if (sortedButtons.length === 0) return null;
    return [<UserAreaButtons key="vc-user-area-buttons" props={props} />];
}
