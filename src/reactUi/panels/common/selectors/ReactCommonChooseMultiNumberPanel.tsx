import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CheckSquare, HelpCircle } from "lucide-react";
import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonChooseMultiNumberPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { GenericSelectModal } from "../../../components/GenericModals.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

function toCssHexColor(color: number | undefined): string | undefined {
    if (color == null) {
        return undefined;
    }
    return `#${color.toString(16).padStart(6, "0")}`;
}

export function ReactCommonChooseMultiNumberPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonChooseMultiNumberPanel.OpenData>;
    openData : Common_View_CommonChooseMultiNumberPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [selectedSet, setSelectedSet] = useState<Set<number>>(
        () => new Set(openData?.currentNumberArray ?? []),
    );
    const [textMap, setTextMap] = useState<Map<number, string>>(() => new Map());

    useEffect(() => {
        setSelectedSet(new Set(openData?.currentNumberArray ?? []));
    }, [openData]);

    const sortedNumbers = useMemo(() => {
        if (!openData) {
            return [];
        }
        return openData.availableNumberArray.concat().sort((a, b) => a - b);
    }, [openData]);

    useEffect(() => {
        if (!openData) {
            setTextMap(new Map());
            return;
        }
        let cancelled = false;
        void Promise.all(
            sortedNumbers.map(async num => [num, await openData.getNumberMainText(num)] as const),
        ).then(entries => {
            if (cancelled) {
                return;
            }
            const next = new Map<number, string>();
            for (const [num, txt] of entries) {
                next.set(num, txt);
            }
            setTextMap(next);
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

    const isAllSelected = sortedNumbers.length > 0 && sortedNumbers.every(n => selectedSet.has(n));
    const cols          = Math.max(2, Math.min(4, openData.columnsCount ?? 2));
    const columnsClass  = cols === 4
        ? "grid-cols-2 sm:grid-cols-4"
        : cols === 3
            ? "grid-cols-2 sm:grid-cols-3"
            : "grid-cols-1 sm:grid-cols-2";

    const handleToggleAll = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        if (isAllSelected) {
            setSelectedSet(new Set());
        } else {
            setSelectedSet(new Set(sortedNumbers));
        }
    };

    const handleConfirm = (): void => {
        const result = [...selectedSet].sort((a, b) => a - b);
        if (openData.maxChooseCount != null && result.length > openData.maxChooseCount) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.A0148, openData.maxChooseCount));
            return;
        }
        if (openData.minChooseCount != null && result.length < openData.minChooseCount) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.A0150, openData.minChooseCount));
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        openData.callbackOnConfirm(result);
        GamePanels_Manager.closePanel(config);
    };

    return (
        <GenericSelectModal
            isOpen={true}
            mode="multi"
            title={openData.getTitleText() ?? Lang_Constants.UndefinedError}
            icon={<CheckSquare className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            items={sortedNumbers}
            getKey={num => num}
            isSelected={num => selectedSet.has(num)}
            columnsClass={columnsClass}
            maxWidthClass={cols >= 3 ? "max-w-4xl" : "max-w-2xl"}
            showSelectAll={true}
            isAllSelected={isAllSelected}
            onToggleAll={handleToggleAll}
            selectedText={`${Lang_Utils.getText(Lang_TextType.TextType.B1274)}: ${selectedSet.size} / ${openData.availableNumberArray.length}`}
            onHelp={openData.getHelpText ? () => {
                const helpFunc = openData.getHelpText;
                if (helpFunc) {
                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                        getContent : () => helpFunc(),
                    });
                }
            } : undefined}
            onClose={handleClose}
            onConfirm={handleConfirm}
            onItemClick={num => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                setSelectedSet(prev => {
                    const next = new Set(prev);
                    if (next.has(num)) {
                        next.delete(num);
                    } else {
                        next.add(num);
                    }
                    return next;
                });
            }}
            renderItem={num => {
                const textColor = toCssHexColor(openData.getNumberMainTextColor?.(num));
                const mainText  = textMap.get(num) ?? "...";
                return (
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                            {openData.showNumber && (
                                <span className="shrink-0 font-mono text-xs tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                                    #{num}
                                </span>
                            )}
                            <span
                                className="truncate text-xs font-semibold"
                                style={{ color : textColor ?? "var(--tw-text-primary)" }}
                            >
                                {mainText}
                            </span>
                        </div>
                        {openData.callbackOnHelp && (
                            <span
                                role="button"
                                tabIndex={0}
                                onClick={e => {
                                    e.stopPropagation();
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    openData.callbackOnHelp?.(num);
                                }}
                                onKeyDown={e => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        openData.callbackOnHelp?.(num);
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
