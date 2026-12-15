import { useEffect, useState, type ReactNode } from "react";
import { Filter, HelpCircle, RotateCcw, Search, Trash2 } from "lucide-react";
import {
    AuxiliaryTypes_CoStatisticsFilter,
    Common_Model_CommonModel,
    GameModes_Constants,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    NormalMap_Model_NormalMapModel,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Turns_Constants,
    type Common_View_CommonCoStatisticsFilterPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

function checkIsEmptyFilter(filter: AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter): boolean {
    return (filter.normalMapId == null)
        && (filter.gameMode == null)
        && (filter.minTurnIndex == null)
        && (filter.maxTurnIndex == null)
        && (filter.minRankScore == null)
        && (filter.maxRankScore == null)
        && (filter.hasFog == null)
        && (!filter.includeMirrorGame)
        && (!filter.showDeprecatedCo);
}

export function ReactCommonCoStatisticsFilterPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonCoStatisticsFilterPanel.OpenData>;
    openData : Common_View_CommonCoStatisticsFilterPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [filter, setFilter] = useState<AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter>(
        () => openData?.filter?.clone() ?? new AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter(),
    );
    const [mapName, setMapName] = useState<string>("");
    const [, setRev]            = useState(0);

    useEffect(() => {
        if (openData) {
            setFilter(openData.filter?.clone() ?? new AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter());
        }
    }, [openData]);

    useEffect(() => {
        const normalMapId = filter.normalMapId;
        if (normalMapId == null) {
            setMapName("");
            return;
        }
        let cancelled = false;
        void NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(normalMapId).then(name => {
            if (!cancelled) {
                setMapName(name ?? Lang_Constants.UndefinedError);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [filter.normalMapId, langTick]);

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

    const touchFilter = (updater: (draft: AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter) => void): void => {
        const cloned = filter.clone();
        updater(cloned);
        setFilter(cloned);
        setRev(v => v + 1);
    };

    const handleModifyNormalMapId = async (): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const normalMapIdSet = new Set<number>();
        for (const gameData of (await Common_Model_CommonModel.getCoStatistics())?.getGameDataArray() ?? []) {
            const id = gameData.getNormalMapId() ?? 0;
            if (id >= 0) {
                normalMapIdSet.add(id);
            }
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNormalMapIdPanel, {
            availableNormalMapIdArray : [...normalMapIdSet],
            getTitleText              : () => Lang_Utils.getText(Lang_TextType.TextType.B0227),
            callback                  : normalMapId => touchFilter(f => {
                f.normalMapId = normalMapId;
            }),
        });
    };

    const renderRow = ({
        label,
        value,
        onModify,
        onDelete,
    }: {
        label     : string;
        value     : string;
        onModify  : () => void;
        onDelete? : () => void;
    }): ReactNode => (
        <div className="tw-elevated-surface flex items-center justify-between gap-3 px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold" style={{ color : "var(--tw-text-muted)" }}>{label}</div>
                <div className="truncate text-xs font-medium" style={{ color : "var(--tw-text-primary)" }}>
                    {value || "--"}
                </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
                <TwButton size="sm" variant="secondary" onClick={onModify}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0317)}
                </TwButton>
                {onDelete && (
                    <TwButton
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            onDelete();
                        }}
                    />
                )}
            </div>
        </div>
    );

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0228)}
            icon={<Filter className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-xl"
            showCloseButton={true}
            closeOnBackdrop={false}
            onClose={handleClose}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <TwButton
                            size="sm"
                            variant="secondary"
                            icon={<HelpCircle className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0312),
                                });
                            }}
                        />
                        <TwButton
                            size="sm"
                            variant="secondary"
                            icon={<RotateCcw className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                setFilter(new AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter());
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0567)}
                        </TwButton>
                    </div>
                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" onClick={handleClose}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                        <TwButton
                            variant="primary"
                            icon={<Search className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
                                openData.callbackOnConfirm(checkIsEmptyFilter(filter) ? undefined : filter);
                                GamePanels_Manager.closePanel(config);
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0228)}
                        </TwButton>
                    </div>
                </div>
            )}
        >
            <div className="space-y-2">
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0225),
                    value    : mapName,
                    onModify : () => void handleModifyNormalMapId(),
                    onDelete : () => touchFilter(f => {
                        delete f.normalMapId;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0153),
                    value    : filter.gameMode == null ? "" : (Lang_Utils.getGameModeName(filter.gameMode) ?? Lang_Constants.UndefinedError),
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
                            availableNumberArray : [
                                GameModes_Constants.ModeId.Versus,
                                GameModes_Constants.ModeId.Free,
                                GameModes_Constants.ModeId.UnrankedMatch,
                                GameModes_Constants.ModeId.RankedMatch,
                                GameModes_Constants.ModeId.AutoTourney,
                            ],
                            currentNumber     : filter.gameMode,
                            keepOrder         : true,
                            getTitleText      : () => Lang_Utils.getText(Lang_TextType.TextType.B0153),
                            getNumberMainText : mode => Lang_Utils.getGameModeName(mode) ?? Lang_Constants.UndefinedError,
                            getNumberHelpText : mode => Lang_Utils.getGameModeHelpText(mode) ?? Lang_Constants.UndefinedError,
                            callbackOnConfirm : mode => touchFilter(f => {
                                f.gameMode = mode;
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        delete f.gameMode;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0611),
                    value    : filter.minTurnIndex == null ? "" : String(filter.minTurnIndex),
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0611),
                            currentValue : filter.minTurnIndex,
                            minValue     : 6,
                            maxValue     : filter.maxTurnIndex ?? Turns_Constants.TurnIndex.MaxLimit,
                            callback     : val => touchFilter(f => {
                                f.minTurnIndex = val;
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        delete f.minTurnIndex;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0621),
                    value    : filter.maxTurnIndex == null ? "" : String(filter.maxTurnIndex),
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0621),
                            currentValue : filter.maxTurnIndex,
                            minValue     : filter.minTurnIndex ?? 6,
                            maxValue     : Turns_Constants.TurnIndex.MaxLimit,
                            callback     : val => touchFilter(f => {
                                f.maxTurnIndex = val;
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        delete f.maxTurnIndex;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0687),
                    value    : filter.minRankScore == null ? "" : String(filter.minRankScore),
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0687),
                            currentValue : filter.minRankScore,
                            minValue     : 0,
                            maxValue     : filter.maxRankScore ?? 9999,
                            callback     : val => touchFilter(f => {
                                f.minRankScore = val;
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        delete f.minRankScore;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0863),
                    value    : filter.maxRankScore == null ? "" : String(filter.maxRankScore),
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0863),
                            currentValue : filter.maxRankScore,
                            minValue     : filter.minRankScore ?? 0,
                            maxValue     : 9999,
                            callback     : val => touchFilter(f => {
                                f.maxRankScore = val;
                            }),
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        delete f.maxRankScore;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B0020),
                    value    : filter.hasFog == null ? "" : (Lang_Utils.getTextForYesOrNo(filter.hasFog) ?? ""),
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        touchFilter(f => {
                            f.hasFog = !f.hasFog;
                        });
                    },
                    onDelete : () => touchFilter(f => {
                        delete f.hasFog;
                    }),
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B1080),
                    value    : Lang_Utils.getTextForYesOrNo(!!filter.includeMirrorGame) ?? "",
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        touchFilter(f => {
                            f.includeMirrorGame = !f.includeMirrorGame;
                        });
                    },
                })}
                {renderRow({
                    label    : Lang_Utils.getText(Lang_TextType.TextType.B1081),
                    value    : Lang_Utils.getTextForYesOrNo(!!filter.showDeprecatedCo) ?? "",
                    onModify : () => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        touchFilter(f => {
                            f.showDeprecatedCo = !f.showDeprecatedCo;
                        });
                    },
                })}
            </div>
        </TwModalFrame>
    );
}
