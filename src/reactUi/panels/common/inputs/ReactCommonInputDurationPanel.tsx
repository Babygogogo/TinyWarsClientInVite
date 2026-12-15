import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeftRight, Clock } from "lucide-react";
import {
    GamePanels_Manager,
    Helpers_Text,
    Keyboard_KbTypes,
    Lang_Utils,
    Numbers_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonInputDurationPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { GenericInputModal } from "../../../components/GenericModals.tsx";
import { TwBadge, TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

const DELTA_ROW_1 = [
    { label : "+1s", delta : 1 },
    { label : "+1m", delta : 60 },
    { label : "+1h", delta : 3600 },
    { label : "+1d", delta : 86400 },
    { label : "-1s", delta : -1 },
    { label : "-1m", delta : -60 },
    { label : "-1h", delta : -3600 },
    { label : "-1d", delta : -86400 },
] as const;

const DELTA_ROW_10 = [
    { label : "+10s", delta : 10 },
    { label : "+10m", delta : 600 },
    { label : "+10h", delta : 36000 },
    { label : "+10d", delta : 864000 },
    { label : "-10s", delta : -10 },
    { label : "-10m", delta : -600 },
    { label : "-10h", delta : -36000 },
    { label : "-10d", delta : -864000 },
] as const;

export function ReactCommonInputDurationPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonInputDurationPanel.OpenData>;
    openData : Common_View_CommonInputDurationPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [value, setValue]             = useState<number>(() => openData?.currentValue ?? 0);
    const [showTenSteps, setShowTen]    = useState(false);

    useEffect(() => {
        if (openData) {
            setValue(openData.currentValue);
            setShowTen(false);
        }
    }, [openData]);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (!openData) {
        return null;
    }

    const applyDelta = (delta: number): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        setValue(prev => Numbers_Utils.getValueInRange({
            minValue : Math.max(0, openData.minValue),
            maxValue : openData.maxValue,
            rawValue : prev + delta,
        }));
    };

    const handleConfirm = (): void => {
        const finalVal = (value >= openData.minValue && value <= openData.maxValue)
            ? value
            : openData.currentValue;
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        GamePanels_Manager.closePanel(config);
        openData.callback(finalVal);
    };

    return (
        <GenericInputModal
            isOpen={true}
            title={openData.title}
            icon={<Clock className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-lg"
            onCancel={handleClose}
            onConfirm={handleConfirm}
            extraLeft={(
                <TwButton
                    size="sm"
                    variant="secondary"
                    icon={<ArrowLeftRight className="h-3.5 w-3.5" />}
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setShowTen(v => !v);
                    }}
                >
                    {showTenSteps ? "1x" : "10x"}
                </TwButton>
            )}
        >
            <div className="space-y-3">
                {openData.tips && (
                    <div className="text-xs whitespace-pre-wrap" style={{ color : "var(--tw-text-muted)" }}>
                        {openData.tips}
                    </div>
                )}

                <div className="tw-elevated-surface flex items-center justify-between gap-3 px-4 py-3">
                    <span className="font-mono text-lg font-bold tabular-nums" style={{ color : "var(--tw-text-primary)" }}>
                        {Lang_Utils.getTimeDurationText2(value)}
                    </span>
                    <TwBadge tone="accent">
                        {`${Helpers_Text.format("%.2f", value / 3600 / 24)}d`}
                    </TwBadge>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                    {DELTA_ROW_1.map(btn => (
                        <TwButton
                            key={btn.label}
                            size="sm"
                            variant="secondary"
                            className="w-full font-mono"
                            onClick={() => applyDelta(btn.delta)}
                        >
                            {btn.label}
                        </TwButton>
                    ))}
                </div>

                {showTenSteps && (
                    <div className="grid grid-cols-4 gap-1.5">
                        {DELTA_ROW_10.map(btn => (
                            <TwButton
                                key={btn.label}
                                size="sm"
                                variant="secondary"
                                className="w-full font-mono"
                                onClick={() => applyDelta(btn.delta)}
                            >
                                {btn.label}
                            </TwButton>
                        ))}
                    </div>
                )}
            </div>
        </GenericInputModal>
    );
}
