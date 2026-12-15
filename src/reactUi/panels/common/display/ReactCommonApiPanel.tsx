import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BookOpen, Code2, X } from "lucide-react";
import {
    ExpressionParsers_Enums,
    ExpressionParsers_Utils,
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonApiPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwBadge, TwButton, TwEmptyState, TwInput } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

const ContextTypeArray: ExpressionParsers_Enums.ContextType[] = [
    ExpressionParsers_Enums.ContextType.CustomCounter,
    ExpressionParsers_Enums.ContextType.Turn,
    ExpressionParsers_Enums.ContextType.Weather,
    ExpressionParsers_Enums.ContextType.WarOperation,
    ExpressionParsers_Enums.ContextType.TaskObjective,
    ExpressionParsers_Enums.ContextType.Fog,
    ExpressionParsers_Enums.ContextType.Player,
    ExpressionParsers_Enums.ContextType.PlayerArray,
    ExpressionParsers_Enums.ContextType.Tile,
    ExpressionParsers_Enums.ContextType.TileArray,
    ExpressionParsers_Enums.ContextType.TileBuff,
    ExpressionParsers_Enums.ContextType.TileBuffArray,
    ExpressionParsers_Enums.ContextType.Unit,
    ExpressionParsers_Enums.ContextType.UnitArray,
    ExpressionParsers_Enums.ContextType.Position,
    ExpressionParsers_Enums.ContextType.PositionArray,
    ExpressionParsers_Enums.ContextType.UnitStatistic,
    ExpressionParsers_Enums.ContextType.UnitStatisticArray,
    ExpressionParsers_Enums.ContextType.Number,
    ExpressionParsers_Enums.ContextType.NumberArray,
    ExpressionParsers_Enums.ContextType.War,
];

interface ApiItemData {
    name         : string;
    langTextType : Lang_TextType.TextType;
    isExtension  : boolean;
}

export function ReactCommonApiPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonApiPanel.OpenData>;
    openData : Common_View_CommonApiPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [contextType, setContextType] = useState<ExpressionParsers_Enums.ContextType>(
        openData?.contextType ?? ExpressionParsers_Enums.ContextType.Unknown,
    );
    const [filterText, setFilterText] = useState("");
    const [selectedName, setSelectedName] = useState<string | null>(null);

    useEffect(() => {
        if (openData) {
            setContextType(openData.contextType);
            setFilterText("");
            setSelectedName(null);
        }
    }, [openData]);

    const fullItemDataArray = useMemo<ApiItemData[]>(() => {
        if (!openData) {
            return [];
        }
        const items: ApiItemData[] = [];
        for (const [identifierName, data] of ExpressionParsers_Utils.getVariableInfoDict(contextType)) {
            if (!data.isHidden) {
                items.push({
                    name         : identifierName,
                    langTextType : data.desc,
                    isExtension  : data.isExtension,
                });
            }
        }
        for (const [identifierName, data] of ExpressionParsers_Utils.getFunctionInfoDict(contextType)) {
            items.push({
                name         : `${identifierName}()`,
                langTextType : data.desc,
                isExtension  : data.isExtension,
            });
        }
        return items.sort((v1, v2) => {
            if (v1.isExtension !== v2.isExtension) {
                return v1.isExtension ? 1 : -1;
            }
            return v1.name.localeCompare(v2.name);
        });
    }, [openData, contextType]);

    const filteredItems = useMemo(() => {
        const q = filterText.trim().toLocaleLowerCase();
        if (!q) {
            return fullItemDataArray;
        }
        return fullItemDataArray.filter(v => v.name.toLocaleLowerCase().includes(q));
    }, [fullItemDataArray, filterText]);

    useEffect(() => {
        if (filteredItems.length === 0) {
            setSelectedName(null);
        } else if (!selectedName || !filteredItems.some(v => v.name === selectedName)) {
            setSelectedName(filteredItems[0].name);
        }
    }, [filteredItems, selectedName]);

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

    const selectedItem = filteredItems.find(v => v.name === selectedName) ?? null;
    const contextName = Lang_Utils.getExpressionParserContextName(contextType) ?? Lang_Constants.UndefinedError;
    const title = `${Lang_Utils.getText(Lang_TextType.TextType.B0131)} (${contextName})`;

    const handleSwitchContext = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            currentNumber        : contextType,
            availableNumberArray : ContextTypeArray,
            keepOrder            : true,
            columnsCount         : 3,
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.B0131),
            getNumberMainText    : num => Lang_Utils.getExpressionParserContextName(num) ?? Lang_Constants.UndefinedError,
            callbackOnConfirm    : newType => {
                setContextType(newType);
                setSelectedName(null);
            },
        });
    };

    const handleOpenTypeId = async (): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonExpressionTypeIdPanel, {
            gameConfig : await GameConfigs_Provider.getLatestGameConfig(),
        });
    };

    return (
        <TwModalPage
            isOpen={true}
            title={title}
            icon={<Code2 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-5xl"
            leftPaneClassName="w-full lg:w-[42%]"
            onClose={handleClose}
            leftPane={(
                <div className="flex h-full flex-col gap-2">
                    <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                            <TwInput
                                value={filterText}
                                onChange={e => setFilterText(e.target.value)}
                                placeholder={Lang_Utils.getText(Lang_TextType.TextType.B0132)}
                            />
                        </div>
                        {filterText && (
                            <TwButton
                                variant="ghost"
                                size="sm"
                                onClick={() => setFilterText("")}
                                title="Clear"
                            >
                                <X className="h-3.5 w-3.5" />
                            </TwButton>
                        )}
                        <TwButton variant="secondary" size="sm" onClick={handleSwitchContext}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0668)}
                        </TwButton>
                    </div>

                    <div className="flex flex-col gap-1 overflow-y-auto pr-1" style={{ maxHeight : "52vh" }}>
                        {filteredItems.length === 0 ? (
                            <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
                        ) : (
                            filteredItems.map(item => {
                                const isSelected = item.name === selectedName;
                                return (
                                    <button
                                        key={item.name}
                                        type="button"
                                        onClick={() => {
                                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                            setSelectedName(item.name);
                                        }}
                                        className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors"
                                        style={{
                                            backgroundColor : isSelected ? "rgba(56, 189, 248, 0.14)" : "rgba(15, 23, 42, 0.55)",
                                            borderColor     : isSelected ? "rgba(56, 189, 248, 0.7)" : "rgba(148, 163, 184, 0.2)",
                                        }}
                                    >
                                        <span className="truncate font-mono text-xs" style={{ color : "var(--tw-text-primary)" }}>
                                            {item.name}
                                        </span>
                                        <TwBadge tone={item.isExtension ? "accent" : "success"}>
                                            {Lang_Utils.getText(
                                                item.isExtension
                                                    ? Lang_TextType.TextType.B1161
                                                    : Lang_TextType.TextType.B1160,
                                            )}
                                        </TwBadge>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <TwButton variant="secondary" size="sm" onClick={() => { void handleOpenTypeId(); }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B1168)}
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.R0020),
                                });
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0130)}
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0061),
                                });
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0129)}
                        </TwButton>
                    </div>
                    <TwButton variant="secondary" size="sm" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                </div>
            )}
        >
            <div className="flex h-full flex-col gap-2">
                {selectedItem ? (
                    <>
                        <div className="flex items-center gap-2 border-b pb-2" style={{ borderColor : "rgba(148, 163, 184, 0.2)" }}>
                            <BookOpen className="h-4 w-4 shrink-0" style={{ color : "var(--tw-accent-primary)" }} />
                            <span className="font-mono text-sm font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                {selectedItem.name}
                            </span>
                            <TwBadge tone={selectedItem.isExtension ? "accent" : "success"}>
                                {Lang_Utils.getText(
                                    selectedItem.isExtension
                                        ? Lang_TextType.TextType.B1161
                                        : Lang_TextType.TextType.B1160,
                                )}
                            </TwBadge>
                        </div>
                        <pre
                            className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed"
                            style={{ color : "var(--tw-text-secondary)" }}
                        >
                            {Lang_Utils.getText(selectedItem.langTextType)}
                        </pre>
                    </>
                ) : (
                    <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
                )}
            </div>
        </TwModalPage>
    );
}
