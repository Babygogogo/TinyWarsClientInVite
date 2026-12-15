import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeftRight, Delete, Hash } from "lucide-react";
import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Numbers_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type AuxiliaryTypes_AuxiliaryTypes,
    type Common_View_CommonInputNullableIntegerPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { GenericInputModal } from "../../../components/GenericModals.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

const OFFSET_VALUES = [1, 10, 100, 1000, 10000, 100000] as const;

function formatOffsetLabel(val: number, sign: "+" | "-"): string {
    return val >= 1000 ? `${sign}${val / 1000}K` : `${sign}${val}`;
}

export function ReactCommonInputNullableIntegerPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonInputNullableIntegerPanel.OpenData>;
    openData : Common_View_CommonInputNullableIntegerPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [value, setValue]           = useState<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>(() => openData?.currentValue ?? null);
    const [showOperators, setShowOps] = useState(false);

    useEffect(() => {
        if (openData) {
            setValue(openData.currentValue ?? null);
            setShowOps(false);
        }
    }, [openData]);

    const handleClose = (sfx = Sounds_Constants.ShortSfxCode.ButtonCancel01): void => {
        Sounds_SoundPlayer.playShortSfx(sfx);
        GamePanels_Manager.closePanel(config);
    };

    const handleConfirm = (): void => {
        if (!openData) {
            return;
        }
        if (value != null && (value < openData.minValue || value > openData.maxValue)) {
            FloatText.showLang(Lang_TextType.TextType.A0098);
            return;
        }
        GamePanels_Manager.closePanel(config);
        openData.callback(value);
    };

    const appendDigit = (digit: number): void => {
        setValue(prev => {
            const v = prev ?? 0;
            return v >= 0 ? v * 10 + digit : v * 10 - digit;
        });
    };

    const applyOffset = (delta: number): void => {
        if (!openData) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        setValue(prev => Numbers_Utils.getValueInRange({
            minValue : openData.minValue,
            maxValue : openData.maxValue,
            rawValue : (prev ?? 0) + delta,
        }));
    };

    useModalKeyboard(openData != null, data => {
        const keys = data.newKeys;
        if (keys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose(Sounds_Constants.ShortSfxCode.ButtonCancel01);
            return;
        }
        if (keys.has(Keyboard_KbTypes.KeyCode.Enter)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
            handleConfirm();
            return;
        }
        if (data.allKeys.has(Keyboard_KbTypes.KeyCode.Control)) {
            if (keys.has(Keyboard_KbTypes.KeyCode.C)) {
                if (navigator?.clipboard?.writeText == null) {
                    FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0275));
                } else {
                    void navigator.clipboard.writeText(`${value}`).then(
                        () => FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.OperationSucceeded)),
                        () => FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0275)),
                    );
                }
                return;
            }
            if (keys.has(Keyboard_KbTypes.KeyCode.V)) {
                if (navigator?.clipboard?.writeText == null) {
                    FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0275));
                } else {
                    void navigator.clipboard.readText().then(
                        text => {
                            const parsed = Number.parseInt(text, 10);
                            if (Number.isNaN(parsed)) {
                                FloatText.showLang(Lang_TextType.TextType.A0098);
                            } else {
                                setValue(parsed);
                                FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.OperationSucceeded));
                            }
                        },
                        () => FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0275)),
                    );
                }
                return;
            }
        }

        const digitMap: ReadonlyArray<[Keyboard_KbTypes.KeyCode, number]> = [
            [Keyboard_KbTypes.KeyCode.Num0, 0],
            [Keyboard_KbTypes.KeyCode.Num1, 1],
            [Keyboard_KbTypes.KeyCode.Num2, 2],
            [Keyboard_KbTypes.KeyCode.Num3, 3],
            [Keyboard_KbTypes.KeyCode.Num4, 4],
            [Keyboard_KbTypes.KeyCode.Num5, 5],
            [Keyboard_KbTypes.KeyCode.Num6, 6],
            [Keyboard_KbTypes.KeyCode.Num7, 7],
            [Keyboard_KbTypes.KeyCode.Num8, 8],
            [Keyboard_KbTypes.KeyCode.Num9, 9],
        ];
        for (const [keyCode, num] of digitMap) {
            if (keys.has(keyCode)) {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                appendDigit(num);
                return;
            }
        }
        if (keys.has(Keyboard_KbTypes.KeyCode.Backspace)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
            setValue(prev => (prev == null ? prev : Math.trunc(prev / 10)));
            return;
        }
        if (keys.has(Keyboard_KbTypes.KeyCode.Add)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            setValue(prev => (prev == null ? prev : Math.abs(prev)));
            return;
        }
        if (keys.has(Keyboard_KbTypes.KeyCode.Sub)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            setValue(prev => (prev == null ? prev : -Math.abs(prev)));
        }
    });

    if (!openData) {
        return null;
    }

    const isOutOfRange = value != null && (value < openData.minValue || value > openData.maxValue);

    return (
        <GenericInputModal
            isOpen={true}
            title={openData.getTitle()}
            subtitle={`${Lang_Utils.getText(Lang_TextType.TextType.B0319)}: [${openData.minValue}, ${openData.maxValue}]`}
            icon={<Hash className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-md"
            onHelp={openData.getHelpText ? () => {
                const helpFunc = openData.getHelpText;
                if (helpFunc) {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                        getContent : () => helpFunc(),
                    });
                }
            } : undefined}
            onCancel={() => handleClose(Sounds_Constants.ShortSfxCode.ButtonCancel01)}
            onConfirm={() => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                handleConfirm();
            }}
            extraLeft={(
                <TwButton
                    size="sm"
                    variant="secondary"
                    icon={<ArrowLeftRight className="h-3.5 w-3.5" />}
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setShowOps(v => !v);
                    }}
                >
                    {showOperators ? "0-9" : "+/-"}
                </TwButton>
            )}
        >
            <div className="space-y-3">
                <div className="tw-elevated-surface flex items-center justify-between gap-3 px-4 py-3">
                    <span className="text-xs" style={{ color : "var(--tw-text-muted)" }}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0319)}: [{openData.minValue}, {openData.maxValue}]
                    </span>
                    <span
                        className="font-mono text-2xl font-bold tabular-nums"
                        style={{ color : isOutOfRange ? "#ff7700" : "var(--tw-text-primary)" }}
                    >
                        {value == null ? Lang_Utils.getText(Lang_TextType.TextType.B0022) : value}
                    </span>
                </div>

                <div className="grid grid-cols-6 gap-1.5">
                    <TwButton
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            setValue(null);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0022)}
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            setValue(openData.minValue);
                        }}
                    >
                        Min
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            setValue(openData.maxValue);
                        }}
                    >
                        Max
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            setValue(v => (v == null ? v : -v));
                        }}
                    >
                        + -
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            setValue(0);
                        }}
                    >
                        C
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<Delete className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
                            setValue(v => (v == null ? v : Math.trunc(v / 10)));
                        }}
                    />
                </div>

                {!showOperators ? (
                    <div className="grid grid-cols-5 gap-1.5">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(num => (
                            <TwButton
                                key={num}
                                size="md"
                                variant="secondary"
                                className="w-full font-mono text-base font-bold"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    appendDigit(num);
                                }}
                            >
                                {num}
                            </TwButton>
                        ))}
                    </div>
                ) : (
                    <div className="space-y-1.5">
                        <div className="grid grid-cols-3 gap-1.5">
                            {OFFSET_VALUES.map(delta => (
                                <TwButton
                                    key={`+${delta}`}
                                    size="sm"
                                    variant="secondary"
                                    className="w-full font-mono"
                                    onClick={() => applyOffset(delta)}
                                >
                                    {formatOffsetLabel(delta, "+")}
                                </TwButton>
                            ))}
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                            {OFFSET_VALUES.map(delta => (
                                <TwButton
                                    key={`-${delta}`}
                                    size="sm"
                                    variant="secondary"
                                    className="w-full font-mono"
                                    onClick={() => applyOffset(-delta)}
                                >
                                    {formatOffsetLabel(delta, "-")}
                                </TwButton>
                            ))}
                        </div>
                    </div>
                )}

                <div className="text-[11px] leading-snug" style={{ color : "var(--tw-text-muted)" }}>
                    {Lang_Utils.getText(Lang_TextType.TextType.A0827)}
                </div>
            </div>
        </GenericInputModal>
    );
}
