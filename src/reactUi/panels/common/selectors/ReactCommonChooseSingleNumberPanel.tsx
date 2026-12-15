import { useEffect, useMemo, useState, type ReactNode } from "react";
import { HelpCircle, ListOrdered } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type AuxiliaryTypes_AuxiliaryTypes,
    type Common_View_CommonChooseSingleNumberPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { GenericSelectModal } from "../../../components/GenericModals.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonChooseSingleNumberPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseSingleNumberPanel.OpenData>;
    openData : Common_View_CommonChooseSingleNumberPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [selectedNum, setSelectedNum] = useState<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>(
        () => openData?.currentNumber,
    );
    const [textMap, setTextMap] = useState<Map<number, string>>(() => new Map());
    const [redMap, setRedMap]   = useState<Map<number, boolean>>(() => new Map());

    useEffect(() => {
        setSelectedNum(openData?.currentNumber);
    }, [openData]);

    const sortedNumbers = useMemo(() => {
        if (!openData) {
            return [];
        }
        const arr = openData.availableNumberArray.concat();
        if (!openData.keepOrder) {
            arr.sort((a, b) => a - b);
        }
        return arr;
    }, [openData]);

    useEffect(() => {
        if (!openData) {
            setTextMap(new Map());
            setRedMap(new Map());
            return;
        }
        let cancelled = false;
        void Promise.all(
            sortedNumbers.map(async num => {
                const [txt, isRed] = await Promise.all([
                    openData.getNumberMainText(num),
                    openData.checkIsNumberRed ? openData.checkIsNumberRed(num) : Promise.resolve(false),
                ]);
                return [num, txt, isRed] as const;
            }),
        ).then(entries => {
            if (cancelled) {
                return;
            }
            const nextText = new Map<number, string>();
            const nextRed  = new Map<number, boolean>();
            for (const [num, txt, isRed] of entries) {
                nextText.set(num, txt);
                nextRed.set(num, isRed);
            }
            setTextMap(nextText);
            setRedMap(nextRed);
        });
        return () => {
            cancelled = true;
        };
    }, [openData, sortedNumbers, langTick]);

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

    const cols = Math.max(2, Math.min(4, openData.columnsCount ?? 2));
    const columnsClass = cols === 4
        ? "grid-cols-2 sm:grid-cols-4"
        : cols === 3
            ? "grid-cols-2 sm:grid-cols-3"
            : "grid-cols-1 sm:grid-cols-2";

    return (
        <GenericSelectModal
            isOpen={true}
            mode="single-two-tap"
            title={openData.getTitleText() ?? Lang_Constants.UndefinedError}
            tips={Lang_Utils.getText(Lang_TextType.TextType.B1249)}
            icon={<ListOrdered className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            items={sortedNumbers}
            getKey={num => num}
            isSelected={num => num === selectedNum}
            columnsClass={columnsClass}
            maxWidthClass={cols >= 3 ? "max-w-4xl" : "max-w-2xl"}
            onSettings={openData.callbackForSettings ? () => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                openData.callbackForSettings?.();
            } : undefined}
            onClose={handleClose}
            onItemClick={num => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                if (selectedNum === num) {
                    openData.callbackOnConfirm(num);
                    GamePanels_Manager.closePanel(config);
                } else {
                    setSelectedNum(num);
                }
            }}
            renderItem={num => {
                const helpText = openData.getNumberHelpText?.(num) ?? null;
                const isRed    = redMap.get(num) ?? false;
                const mainText = textMap.get(num) ?? "...";
                return (
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                            {isRed && (
                                <span
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{ backgroundColor : "var(--tw-danger)" }}
                                />
                            )}
                            {openData.showNumber && (
                                <span className="shrink-0 font-mono text-xs tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                                    #{num}
                                </span>
                            )}
                            <span className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                {mainText}
                            </span>
                        </div>
                        {helpText && (
                            <span
                                role="button"
                                tabIndex={0}
                                onClick={e => {
                                    e.stopPropagation();
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                        getContent : () => helpText || Lang_Constants.UndefinedError,
                                    });
                                }}
                                onKeyDown={e => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                            getContent : () => helpText || Lang_Constants.UndefinedError,
                                        });
                                    }
                                }}
                                className="shrink-0 cursor-pointer p-0.5 opacity-75 hover:opacity-100"
                                style={{ color : "var(--tw-accent-secondary)" }}
                            >
                                <HelpCircle className="h-3.5 w-3.5" />
                            </span>
                        )}
                    </div>
                );
            }}
        />
    );
}
