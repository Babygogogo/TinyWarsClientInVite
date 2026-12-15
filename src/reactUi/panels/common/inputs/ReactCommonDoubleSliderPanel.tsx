import { useEffect, useState, type ReactNode } from "react";
import { HelpCircle, SlidersHorizontal } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonDoubleSliderPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwBadge, TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonDoubleSliderPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonDoubleSliderPanel.OpenData>;
    openData : Common_View_CommonDoubleSliderPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [lower, setLower] = useState<number>(() => openData?.currentLowerNumber ?? 0);
    const [upper, setUpper] = useState<number>(() => openData?.currentUpperNumber ?? 0);

    useEffect(() => {
        if (openData) {
            setLower(openData.currentLowerNumber);
            setUpper(openData.currentUpperNumber);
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

    const min  = openData.minNumber;
    const max  = Math.max(min + 1, openData.maxNumber);
    const span = Math.max(1, max - min);
    const leftPct  = ((lower - min) / span) * 100;
    const rightPct = ((upper - min) / span) * 100;

    const handleConfirm = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        openData.callback(lower, upper);
        GamePanels_Manager.closePanel(config);
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={openData.getTitleText() ?? Lang_Constants.UndefinedError}
            icon={<SlidersHorizontal className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-md"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <div className="flex w-full items-center justify-between gap-2">
                    <div>
                        {openData.getHelpText && (
                            <TwButton
                                size="sm"
                                variant="secondary"
                                icon={<HelpCircle className="h-3.5 w-3.5" />}
                                onClick={() => {
                                    const helpFunc = openData.getHelpText;
                                    if (helpFunc) {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                            getContent : () => helpFunc(),
                                        });
                                    }
                                }}
                            />
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" onClick={handleClose}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                        <TwButton variant="primary" onClick={handleConfirm}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                        </TwButton>
                    </div>
                </div>
            )}
        >
            <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                    <TwBadge tone="accent">{lower}</TwBadge>
                    <span className="text-xs font-semibold" style={{ color : "var(--tw-text-muted)" }}>~</span>
                    <TwBadge tone="accent">{upper}</TwBadge>
                </div>

                {/* Visual Range Track */}
                <div className="tw-elevated-surface space-y-4 p-4">
                    <div className="relative h-2 w-full" style={{ backgroundColor : "var(--tw-bg-input)" }}>
                        <div
                            className="absolute top-0 bottom-0"
                            style={{
                                left            : `${leftPct}%`,
                                width           : `${Math.max(0, rightPct - leftPct)}%`,
                                backgroundColor : "var(--tw-accent-primary)",
                            }}
                        />
                    </div>

                    <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs" style={{ color : "var(--tw-text-secondary)" }}>
                            <span>Min</span>
                            <span className="font-mono font-semibold tabular-nums">{lower}</span>
                        </div>
                        <input
                            type="range"
                            min={min}
                            max={openData.maxNumber}
                            step={1}
                            value={lower}
                            onChange={e => {
                                const next = Number(e.target.value);
                                setLower(next);
                                setUpper(u => Math.max(u, next));
                            }}
                            className="h-2 w-full cursor-pointer"
                            style={{ accentColor : "var(--tw-accent-primary)" }}
                        />
                    </div>

                    <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs" style={{ color : "var(--tw-text-secondary)" }}>
                            <span>Max</span>
                            <span className="font-mono font-semibold tabular-nums">{upper}</span>
                        </div>
                        <input
                            type="range"
                            min={min}
                            max={openData.maxNumber}
                            step={1}
                            value={upper}
                            onChange={e => {
                                const next = Number(e.target.value);
                                setUpper(next);
                                setLower(l => Math.min(l, next));
                            }}
                            className="h-2 w-full cursor-pointer"
                            style={{ accentColor : "var(--tw-accent-primary)" }}
                        />
                    </div>
                </div>
            </div>
        </TwModalFrame>
    );
}
