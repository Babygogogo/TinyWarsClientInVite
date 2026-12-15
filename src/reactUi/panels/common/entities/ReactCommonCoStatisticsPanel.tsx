import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Filter } from "lucide-react";
import {
    Common_Model_CommonModel,
    Cos_Constants,
    GameConfigs_Provider,
    GameModes_Utils,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Helpers_Text,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    WarTypes_Constants,
    WarTypes_Utils,
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_CoStatisticsFilter,
    type Common_View_CommonCoStatisticsPanel,
    type GameConfigs_GameConfig,
    type GamePanels_Types,
} from "../../../../internal.ts";
import type { GameData } from "../../../../proto/schema/CommonProto/NetMessage/MsgCommonGetCoStatistics/GameData.ts";
import { CoHeadImage } from "../../../components/GameSprites.tsx";
import { TwModalPage } from "../../../components/TwModalPage.tsx";
import { TwButton, TwEmptyState } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

interface CoStatRow {
    gameConfig         : GameConfigs_GameConfig.GameConfig;
    coId               : number;
    allReplaysCount    : number;
    rankedReplaysCount : number;
    rankedBanCount     : number;
    rankedWin          : number;
    rankedLose         : number;
    rankedDraw         : number;
    allWin             : number;
    allLose            : number;
    allDraw            : number;
}

let _previousFilter: AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter>;

function checkIsMeetFilter(
    gameData: GameData,
    filter: AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter>,
): boolean {
    const normalMapId = filter?.normalMapId;
    if (normalMapId != null && gameData.getNormalMapId() !== normalMapId) {
        return false;
    }
    if (!filter?.includeMirrorGame) {
        const coIdArray = gameData.getPickedCoIdArray();
        if (coIdArray?.length !== 2 || coIdArray[0] === coIdArray[1]) {
            return false;
        }
    }

    const warType  = gameData.getWarType() ?? 0;
    const gameMode = filter?.gameMode;
    if (gameMode != null && GameModes_Utils.getEnum(warType) !== gameMode) {
        return false;
    }
    const hasFog = filter?.hasFog;
    if (hasFog != null && WarTypes_Utils.checkHasFog(warType) !== hasFog) {
        return false;
    }

    const turnIndex = gameData.getTurnIndex() ?? 0;
    if (filter?.maxTurnIndex != null && turnIndex > filter.maxTurnIndex) {
        return false;
    }
    if (filter?.minTurnIndex != null && turnIndex < filter.minTurnIndex) {
        return false;
    }

    const rankScoreArray = gameData.getRankScoreArray();
    if (filter?.maxRankScore != null) {
        if (!rankScoreArray?.length || rankScoreArray.some(v => v < 0 || v > filter.maxRankScore!)) {
            return false;
        }
    }
    if (filter?.minRankScore != null) {
        if (!rankScoreArray?.length || rankScoreArray.some(v => v < 0 || v < filter.minRankScore!)) {
            return false;
        }
    }
    return true;
}

function formatStatsBlock(
    replaysCount : number,
    banCount     : number | null,
    win          : number,
    lose         : number,
    draw         : number,
): { counts : string[]; pcts : string[] } {
    const gamesCount = win + lose + draw;
    const pickPct    = replaysCount === 0 ? "--" : Helpers_Text.format("%.2f%%", (gamesCount * 100) / replaysCount);
    const banPct     = (replaysCount === 0 || banCount == null) ? "--" : Helpers_Text.format("%.2f%%", (banCount * 100) / replaysCount);
    const winPct     = gamesCount === 0 ? "--" : Helpers_Text.format("%.2f%%", (win * 100) / gamesCount);
    const losePct    = gamesCount === 0 ? "--" : Helpers_Text.format("%.2f%%", (lose * 100) / gamesCount);
    const drawPct    = gamesCount === 0 ? "--" : Helpers_Text.format("%.2f%%", (draw * 100) / gamesCount);
    return {
        counts : [String(gamesCount), String(banCount ?? "--"), String(win), String(lose), String(draw)],
        pcts   : [pickPct, banPct, winPct, losePct, drawPct],
    };
}

export function ReactCommonCoStatisticsPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonCoStatisticsPanel.OpenData>;
    openData : Common_View_CommonCoStatisticsPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [activeFilter, setActiveFilter] = useState<
        AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter>
    >(() => (openData?.usePreviousFilter ? _previousFilter : openData?.filter));

    const [rows, setRows]                         = useState<CoStatRow[]>([]);
    const [headerRankedCount, setHeaderRanked]    = useState(0);
    const [headerAllCount, setHeaderAll]          = useState(0);

    useEffect(() => {
        if (!openData) {
            return;
        }
        const nextFilter = openData.usePreviousFilter ? _previousFilter : openData.filter;
        _previousFilter = nextFilter;
        setActiveFilter(nextFilter);
    }, [openData]);

    useEffect(() => {
        if (!openData) {
            setRows([]);
            return;
        }
        let cancelled = false;

        void (async () => {
            const coStatistics = await Common_Model_CommonModel.getCoStatistics();
            if (cancelled || !coStatistics) {
                if (!cancelled) {
                    setRows([]);
                    setHeaderRanked(0);
                    setHeaderAll(0);
                }
                return;
            }

            const gameDataArray = coStatistics.getGameDataArray() ?? [];
            let hdrRanked       = 0;
            let hdrAll          = 0;
            for (const g of gameDataArray) {
                if (!checkIsMeetFilter(g, activeFilter)) {
                    continue;
                }
                if (WarTypes_Utils.checkIsMrw(g.getWarType() ?? 0)) {
                    ++hdrRanked;
                }
                ++hdrAll;
            }

            const configVersion = coStatistics.getConfigVersion();
            const gameConfig    = configVersion == null ? null : await GameConfigs_Provider.getGameConfig(configVersion);
            if (cancelled) {
                return;
            }
            setHeaderRanked(hdrRanked);
            setHeaderAll(hdrAll);
            if (!gameConfig || !gameDataArray.length) {
                setRows([]);
                return;
            }

            const coDataDict = new Map<number, {
                rankedBan  : number;
                rankedWin  : number;
                rankedLose : number;
                rankedDraw : number;
                allWin     : number;
                allLose    : number;
                allDraw    : number;
            }>();
            const banDict = new Map<number, number>();
            let rankedReplaysCount = 0;
            let allReplaysCount    = 0;

            for (const gameData of gameDataArray) {
                if (!checkIsMeetFilter(gameData, activeFilter)) {
                    continue;
                }
                const pickedCoIdArray = gameData.getPickedCoIdArray();
                if (pickedCoIdArray?.length !== 2) {
                    continue;
                }
                const warType  = gameData.getWarType() ?? 0;
                const isRanked = (warType === WarTypes_Constants.WarTypeId.MrwFog) || (warType === WarTypes_Constants.WarTypeId.MrwStd);
                if (isRanked) {
                    ++rankedReplaysCount;
                    for (const coId of gameData.getBannedCoIdArray()) {
                        banDict.set(coId, (banDict.get(coId) ?? 0) + 1);
                    }
                }
                ++allReplaysCount;

                const winnerPlayerIndex = gameData.getWinnerPlayerIndex() ?? 0;
                for (let i = 0; i < pickedCoIdArray.length; ++i) {
                    const coId = pickedCoIdArray[i];
                    let entry  = coDataDict.get(coId);
                    if (!entry) {
                        entry = {
                            rankedBan  : 0,
                            rankedWin  : 0,
                            rankedLose : 0,
                            rankedDraw : 0,
                            allWin     : 0,
                            allLose    : 0,
                            allDraw    : 0,
                        };
                        coDataDict.set(coId, entry);
                    }
                    if (winnerPlayerIndex === 0) {
                        ++entry.allDraw;
                        if (isRanked) {
                            ++entry.rankedDraw;
                        }
                    } else if (winnerPlayerIndex === i + 1) {
                        ++entry.allWin;
                        if (isRanked) {
                            ++entry.rankedWin;
                        }
                    } else {
                        ++entry.allLose;
                        if (isRanked) {
                            ++entry.rankedLose;
                        }
                    }
                }
            }

            for (const [coId, coData] of coDataDict) {
                const banCount = banDict.get(coId);
                if (banCount != null) {
                    coData.rankedBan = banCount;
                }
            }

            const showDeprecatedCo   = activeFilter?.showDeprecatedCo;
            const availableCoIdArray = [...coDataDict.keys()].sort((v1, v2) =>
                (gameConfig.getCoBasicCfg(v1)?.getName() ?? "").localeCompare(gameConfig.getCoBasicCfg(v2)?.getName() ?? ""),
            );

            const built: CoStatRow[] = [];
            for (const displayCategory of Cos_Constants.DisplayCategoryArray) {
                const coIdArray1 = availableCoIdArray.filter(v => gameConfig.getCoBasicCfg(v)?.getDisplayCategoryId() === displayCategory);
                if (!coIdArray1.length) {
                    continue;
                }
                for (const force of Cos_Constants.ForceArray) {
                    const coIdArray2 = coIdArray1.filter(v => gameConfig.getCoBasicCfg(v)?.getForce() === force);
                    for (const coId of coIdArray2) {
                        if (!showDeprecatedCo && !gameConfig.getCoBasicCfg(coId)?.getIsEnabledForMrwAndAtw()) {
                            continue;
                        }
                        const coData = Helpers_Misc.getExisted(coDataDict.get(coId));
                        built.push({
                            gameConfig         : gameConfig,
                            coId               : coId,
                            allReplaysCount    : allReplaysCount,
                            rankedReplaysCount : rankedReplaysCount,
                            rankedBanCount     : coData.rankedBan,
                            rankedWin          : coData.rankedWin,
                            rankedLose         : coData.rankedLose,
                            rankedDraw         : coData.rankedDraw,
                            allWin             : coData.allWin,
                            allLose            : coData.allLose,
                            allDraw            : coData.allDraw,
                        });
                    }
                }
            }

            if (!cancelled) {
                setRows(built);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [openData, activeFilter, langTick]);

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

    const rowLabels = [
        Lang_Utils.getText(Lang_TextType.TextType.B1074),
        Lang_Utils.getText(Lang_TextType.TextType.B0606),
        Lang_Utils.getText(Lang_TextType.TextType.B0550),
        Lang_Utils.getText(Lang_TextType.TextType.B0551),
        Lang_Utils.getText(Lang_TextType.TextType.B0552),
    ];

    return (
        <TwModalPage
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B1076)}
            subtitle={`(${Lang_Utils.getText(Lang_TextType.TextType.B0610)}: ${headerRankedCount}, ${Lang_Utils.getText(Lang_TextType.TextType.B0877)}: ${headerAllCount})`}
            icon={<BarChart3 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-5xl"
            onClose={handleClose}
            onHelp={() => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0903),
                });
            }}
            headerRight={(
                <TwButton
                    size="sm"
                    variant="secondary"
                    icon={<Filter className="h-3.5 w-3.5" />}
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonCoStatisticsFilterPanel, {
                            filter            : activeFilter,
                            callbackOnConfirm : nextFilter => {
                                _previousFilter = nextFilter;
                                setActiveFilter(nextFilter);
                            },
                        });
                    }}
                >
                    {Lang_Utils.getText(Lang_TextType.TextType.B0228)}
                </TwButton>
            )}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            {rows.length === 0 ? (
                <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
            ) : (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {rows.map(row => {
                        const ranked = formatStatsBlock(
                            row.rankedReplaysCount,
                            row.rankedBanCount,
                            row.rankedWin,
                            row.rankedLose,
                            row.rankedDraw,
                        );
                        const all = formatStatsBlock(
                            row.allReplaysCount,
                            null,
                            row.allWin,
                            row.allLose,
                            row.allDraw,
                        );
                        return (
                            <button
                                key={row.coId}
                                type="button"
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonCoInfoPanel, {
                                        coId       : row.coId,
                                        gameConfig : row.gameConfig,
                                    });
                                }}
                                className="tw-chamfer-control cursor-pointer text-left transition hover:brightness-110"
                                style={{ background : "var(--tw-metallic-border)" }}
                            >
                                <div
                                    className="tw-chamfer-control-inner flex items-stretch gap-3 p-3"
                                    style={{ backgroundColor : "var(--tw-bg-elevated)" }}
                                >
                                    <div className="flex w-28 shrink-0 flex-col items-center justify-center gap-1 border-r pr-3" style={{ borderColor : "var(--tw-border-subtle)" }}>
                                        <CoHeadImage gameConfig={row.gameConfig} coId={row.coId} size={46} />
                                        <span className="font-mono text-[10px]" style={{ color : "var(--tw-text-muted)" }}>
                                            #{row.coId}
                                        </span>
                                        <span className="max-w-full truncate text-xs font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                            {row.gameConfig.getCoBasicCfg(row.coId)?.getName() ?? Lang_Constants.UndefinedError}
                                        </span>
                                    </div>

                                    <div className="min-w-0 flex-1 text-[11px] tabular-nums">
                                        <div className="grid grid-cols-5 gap-1 pb-1 font-semibold" style={{ color : "var(--tw-text-muted)" }}>
                                            <span />
                                            <span className="col-span-2 text-center">{Lang_Utils.getText(Lang_TextType.TextType.B1075)}</span>
                                            <span className="col-span-2 text-center">{Lang_Utils.getText(Lang_TextType.TextType.B0120)}</span>
                                        </div>
                                        {rowLabels.map((lbl, idx) => (
                                            <div key={idx} className="grid grid-cols-5 gap-1 py-0.5">
                                                <span className="truncate" style={{ color : "var(--tw-text-secondary)" }}>{lbl}</span>
                                                <span className="text-right font-mono" style={{ color : "var(--tw-text-primary)" }}>{ranked.counts[idx]}</span>
                                                <span className="text-right font-mono" style={{ color : "var(--tw-accent-primary)" }}>{ranked.pcts[idx]}</span>
                                                <span className="text-right font-mono" style={{ color : "var(--tw-text-primary)" }}>{all.counts[idx]}</span>
                                                <span className="text-right font-mono" style={{ color : "var(--tw-accent-secondary)" }}>{all.pcts[idx]}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}
        </TwModalPage>
    );
}
