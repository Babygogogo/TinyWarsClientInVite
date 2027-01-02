import { useState } from "react";
import {
    AppSessions_LocalSettingsController,
    Lang_TextType,
    LocalData_Storage,
} from "../../../internal.ts";
import type { RwPauseTimeOpenData } from "../../bridge/ReactWarDialogsBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { NumberInput } from "../../primitives/Input.tsx";
import { Switch } from "../../primitives/Switch.tsx";
import { WAR_DIALOG_Z_BASE, WarDialogOverlay } from "./WarDialogOverlay.tsx";

const PAUSE_TIME_PRESETS = [0, 250, 500, 1000] as const;

export interface ReplayPauseTimeModalProps {
    readonly openData: RwPauseTimeOpenData;
    readonly onClose: () => void;
}

export function ReplayPauseTimeModal({ openData: _openData, onClose }: ReplayPauseTimeModalProps) {
    const { t } = useLang();
    void _openData;

    const [pauseTime, setPauseTime] = useState<number>(() => LocalData_Storage.getReplayPauseTime());
    const [showTurnStartPopup, setShowTurnStartPopup] = useState<boolean>(
        () => LocalData_Storage.getIsShowReplayTurnStartPopup(),
    );

    const handlePauseTimeChange = (nextValue: number): void => {
        const clamped = Math.min(5000, Math.max(0, Math.trunc(nextValue)));
        setPauseTime(clamped);
        AppSessions_LocalSettingsController.setReplayPauseTime(clamped);
    };

    const handleTurnStartPopupChange = (checked: boolean): void => {
        setShowTurnStartPopup(checked);
        AppSessions_LocalSettingsController.setIsShowReplayTurnStartPopup(checked);
    };

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="RwPauseTimePanel"
            zClassName={WAR_DIALOG_Z_BASE}
            size="sm"
            title={t(Lang_TextType.TextType.B0846)}
            footer={(
                <Button type="button" variant="primary" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                    <NumberInput
                        label={t(Lang_TextType.TextType.B0846)}
                        hint={t(Lang_TextType.TextType.A0290)}
                        value={pauseTime}
                        min={0}
                        max={5000}
                        step={50}
                        onValueChange={handlePauseTimeChange}
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                        {PAUSE_TIME_PRESETS.map(preset => (
                            <Button
                                key={preset}
                                type="button"
                                size="sm"
                                variant={pauseTime === preset ? "primary" : "secondary"}
                                data-pause-preset={preset}
                                onClick={() => handlePauseTimeChange(preset)}
                            >
                                {`${preset}ms`}
                            </Button>
                        ))}
                    </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-control border border-border-subtle bg-surface-2 px-3 py-2.5">
                    <span className="min-w-0 flex-1 text-sm font-medium text-text-primary">
                        {t(Lang_TextType.TextType.B1337)}
                    </span>
                    <Switch
                        checked={showTurnStartPopup}
                        onCheckedChange={handleTurnStartPopupChange}
                        aria-label={t(Lang_TextType.TextType.B1337)}
                    />
                </div>
            </div>
        </WarDialogOverlay>
    );
}
