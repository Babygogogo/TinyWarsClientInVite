import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Filter, HelpCircle, RotateCcw } from "lucide-react";
import {
    AuxiliaryTypes_CoStatisticsFilter,
    Common_Model_CommonModel,
    Cos_Constants,
    GameConfigs_Provider,
    type GameConfigs_GameConfig,
    GameModes_Constants,
    GameModes_Utils,
    Helpers_ImageSource,
    Helpers_Text,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    NormalMap_Model_NormalMapModel,
    Turns_Constants,
    UiBridges_AppUiBridge,
    VisualAssets_ColorTokens,
    WarTypes_Constants,
    WarTypes_Utils,
} from "../../../internal.ts";
import type { GameData } from "../../../proto/schema/CommonProto/NetMessage/MsgCommonGetCoStatistics/GameData.ts";
import type { S as CoStatisticsResponse } from "../../../proto/schema/CommonProto/NetMessage/MsgCommonGetCoStatistics/S.ts";
import { openPanelOrLegacy } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Badge } from "../../primitives/Badge.tsx";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState, Spinner } from "../../primitives/EmptyState.tsx";
import { Input } from "../../primitives/Input.tsx";
import { getOverlayHeaderIconButtonClassName } from "../../primitives/OverlayChrome.tsx";
import { Select, type SelectOption } from "../../primitives/Select.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { Switch } from "../../primitives/Switch.tsx";
import type { CoStatisticsOpenData } from "./profileSliceStore.ts";

let _previousFilter: AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter | undefined;

export function resetCoStatisticsFilterForTest(): void {
    _previousFilter = undefined;
}

interface CoAggData {
    rankedBan: number;
    rankedWin: number;
    rankedLose: number;
    rankedDraw: number;
    allWin: number;
    allLose: number;
    allDraw: number;
}

interface CoStatRow {
    readonly coId: number;
    readonly name: string;
    readonly force: number;
    readonly rankedCount: number;
    readonly rankedBan: number;
    readonly rankedWin: number;
    readonly rankedLose: number;
    readonly rankedDraw: number;
    readonly allCount: number;
    readonly allWin: number;
    readonly allLose: number;
    readonly allDraw: number;
}

function _checkIsMeetFilter(
    gameData: GameData,
    filter: AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter | null | undefined,
): boolean {
    if (filter?.normalMapId != null && gameData.getNormalMapId() !== filter.normalMapId) {
        return false;
    }
    if (!filter?.includeMirrorGame) {
        const coIds = gameData.getPickedCoIdArray();
        if ((coIds?.length !== 2) || (coIds[0] === coIds[1])) {
            return false;
        }
    }
    const warType = gameData.getWarType() ?? 0;
    if (filter?.gameMode != null && GameModes_Utils.getEnum(warType) !== filter.gameMode) {
        return false;
    }
    if (filter?.hasFog != null && WarTypes_Utils.checkHasFog(warType) !== filter.hasFog) {
        return false;
    }
    const turnIndex = gameData.getTurnIndex() ?? 0;
    if (filter?.maxTurnIndex != null && turnIndex > filter.maxTurnIndex) {
        return false;
    }
    if (filter?.minTurnIndex != null && turnIndex < filter.minTurnIndex) {
        return false;
    }
    const rankScores = gameData.getRankScoreArray();
    if (filter?.maxRankScore != null) {
        if ((!rankScores?.length) || rankScores.some(v => (v < 0) || (v > filter.maxRankScore!))) {
            return false;
        }
    }
    if (filter?.minRankScore != null) {
        if ((!rankScores?.length) || rankScores.some(v => (v < 0) || (v < filter.minRankScore!))) {
            return false;
        }
    }
    return true;
}

function _countActiveFilters(filter: AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter): number {
    let count = 0;
    if (filter.normalMapId != null) {
        ++count;
    }
    if (filter.gameMode != null) {
        ++count;
    }
    if (filter.hasFog != null) {
        ++count;
    }
    if (filter.minTurnIndex != null) {
        ++count;
    }
    if (filter.maxTurnIndex != null) {
        ++count;
    }
    if (filter.minRankScore != null) {
        ++count;
    }
    if (filter.maxRankScore != null) {
        ++count;
    }
    if (filter.includeMirrorGame) {
        ++count;
    }
    if (filter.showDeprecatedCo) {
        ++count;
    }
    return count;
}

function _pct(num: number, denom: number): string {
    return denom === 0 ? "--" : Helpers_Text.format("%.2f%%", (num * 100) / denom);
}

function _parseNullableInt(raw: string, min: number, max: number): number | null {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
        return null;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || !Number.isInteger(num)) {
        return null;
    }
    return Math.min(max, Math.max(min, num));
}

export interface CoStatisticsModalProps {
    readonly open: boolean;
    readonly request: CoStatisticsOpenData;
    readonly onClose: () => void;
}

const ANY_OPTION_VALUE = "__any__";

export function CoStatisticsModal({ open, request, onClose }: CoStatisticsModalProps) {
    const { t } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";

    const [filter, setFilter] = useState<AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter>(() => {
        const initial = request.usePreviousFilter ? _previousFilter : request.filter;
        return initial?.clone() ?? new AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter();
    });
    const [filterExpanded, setFilterExpanded] = useState(false);

    const [statsData, setStatsData] = useState<CoStatisticsResponse | null>(null);
    const [gameConfig, setGameConfig] = useState<GameConfigs_GameConfig.GameConfig | null>(null);
    const [mapNames, setMapNames] = useState<ReadonlyMap<number, string>>(() => new Map());
    const [isLoading, setIsLoading] = useState(false);

    const [minTurnDraft, setMinTurnDraft] = useState(filter.minTurnIndex != null ? String(filter.minTurnIndex) : "");
    const [maxTurnDraft, setMaxTurnDraft] = useState(filter.maxTurnIndex != null ? String(filter.maxTurnIndex) : "");
    const [minRankDraft, setMinRankDraft] = useState(filter.minRankScore != null ? String(filter.minRankScore) : "");
    const [maxRankDraft, setMaxRankDraft] = useState(filter.maxRankScore != null ? String(filter.maxRankScore) : "");

    useEffect(() => {
        if (!open) {
            return;
        }
        const initial = (request.usePreviousFilter ? _previousFilter : request.filter)?.clone()
            ?? new AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter();
        _previousFilter = initial.clone();
        setFilter(initial);
        setMinTurnDraft(initial.minTurnIndex != null ? String(initial.minTurnIndex) : "");
        setMaxTurnDraft(initial.maxTurnIndex != null ? String(initial.maxTurnIndex) : "");
        setMinRankDraft(initial.minRankScore != null ? String(initial.minRankScore) : "");
        setMaxRankDraft(initial.maxRankScore != null ? String(initial.maxRankScore) : "");
        setFilterExpanded(false);

        let cancelled = false;
        setIsLoading(true);
        void (async () => {
            try {
                const stats = await Common_Model_CommonModel.getCoStatistics();
                if (cancelled) {
                    return;
                }
                setStatsData(stats ?? null);
                const version = stats?.getConfigVersion();
                if (version != null) {
                    const cfg = await GameConfigs_Provider.getGameConfig(version).catch(() => null);
                    if (!cancelled) {
                        setGameConfig(cfg ?? null);
                    }
                } else {
                    setGameConfig(null);
                }

                const mapIdSet = new Set<number>();
                for (const gd of stats?.getGameDataArray() ?? []) {
                    const mapId = gd.getNormalMapId() ?? -1;
                    if (mapId >= 0) {
                        mapIdSet.add(mapId);
                    }
                }
                const namePairs = await Promise.all(
                    Array.from(mapIdSet).map(async mapId => {
                        const name = await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(mapId).catch(() => null);
                        return [mapId, name ?? `#${mapId}`] as const;
                    }),
                );
                if (!cancelled) {
                    setMapNames(new Map(namePairs));
                }
            } finally {
                if (!cancelled) {
                    setIsLoading(false);
                }
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [open, request]);

    const updateFilter = (mutator: (draft: AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter) => void): void => {
        setFilter(prev => {
            const next = prev.clone();
            mutator(next);
            _previousFilter = next.clone();
            return next;
        });
    };

    const handleResetFilter = (): void => {
        const empty = new AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter();
        _previousFilter = empty.clone();
        setFilter(empty);
        setMinTurnDraft("");
        setMaxTurnDraft("");
        setMinRankDraft("");
        setMaxRankDraft("");
    };

    const aggregated = useMemo(() => {
        const gameDataArray = statsData?.getGameDataArray() ?? [];
        const coDataDict = new Map<number, CoAggData>();
        const banDict = new Map<number, number>();
        let rankedReplaysCount = 0;
        let allReplaysCount = 0;

        for (const gd of gameDataArray) {
            if (!_checkIsMeetFilter(gd, filter)) {
                continue;
            }
            const warType = gd.getWarType() ?? 0;
            const isRanked = (warType === WarTypes_Constants.WarTypeId.MrwFog)
                || (warType === WarTypes_Constants.WarTypeId.MrwStd);
            if (isRanked) {
                ++rankedReplaysCount;
            }
            ++allReplaysCount;

            const picked = gd.getPickedCoIdArray();
            if (picked?.length !== 2) {
                continue;
            }
            if (isRanked) {
                for (const coId of gd.getBannedCoIdArray()) {
                    banDict.set(coId, (banDict.get(coId) ?? 0) + 1);
                }
            }
            const winnerPlayerIndex = gd.getWinnerPlayerIndex() ?? 0;
            for (let i = 0; i < picked.length; ++i) {
                const coId = picked[i];
                let entry = coDataDict.get(coId);
                if (entry == null) {
                    entry = {
                        rankedBan: 0,
                        rankedWin: 0,
                        rankedLose: 0,
                        rankedDraw: 0,
                        allWin: 0,
                        allLose: 0,
                        allDraw: 0,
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

        for (const [coId, entry] of coDataDict) {
            const ban = banDict.get(coId);
            if (ban != null) {
                entry.rankedBan = ban;
            }
        }

        const rows: CoStatRow[] = [];
        if (gameConfig != null) {
            const sortedIds = Array.from(coDataDict.keys()).sort((a, b) => (
                (gameConfig.getCoBasicCfg(a)?.getName() ?? "").localeCompare(gameConfig.getCoBasicCfg(b)?.getName() ?? "")
            ));
            for (const displayCategory of Cos_Constants.DisplayCategoryArray) {
                const ids1 = sortedIds.filter(id => gameConfig.getCoBasicCfg(id)?.getDisplayCategoryId() === displayCategory);
                for (const force of Cos_Constants.ForceArray) {
                    const ids2 = ids1.filter(id => gameConfig.getCoBasicCfg(id)?.getForce() === force);
                    for (const coId of ids2) {
                        const cfg = gameConfig.getCoBasicCfg(coId);
                        if (!filter.showDeprecatedCo && !cfg?.getIsEnabledForMrwAndAtw()) {
                            continue;
                        }
                        const d = coDataDict.get(coId)!;
                        rows.push({
                            coId,
                            name: cfg?.getName() ?? Lang_Constants.UndefinedError,
                            force: cfg?.getForce() ?? 0,
                            rankedCount: d.rankedWin + d.rankedLose + d.rankedDraw,
                            rankedBan: d.rankedBan,
                            rankedWin: d.rankedWin,
                            rankedLose: d.rankedLose,
                            rankedDraw: d.rankedDraw,
                            allCount: d.allWin + d.allLose + d.allDraw,
                            allWin: d.allWin,
                            allLose: d.allLose,
                            allDraw: d.allDraw,
                        });
                    }
                }
            }
        }

        return { rankedReplaysCount, allReplaysCount, rows };
    }, [statsData, gameConfig, filter]);

    const activeFilterCount = _countActiveFilters(filter);

    const mapOptions = useMemo<SelectOption<string>[]>(() => {
        const list: SelectOption<string>[] = [
            { value: ANY_OPTION_VALUE, label: t(Lang_TextType.TextType.B0776) },
        ];
        const entries = Array.from(mapNames.entries()).sort((a, b) => a[1].localeCompare(b[1]));
        for (const [id, name] of entries) {
            list.push({ value: String(id), label: `${name} (#${id})` });
        }
        return list;
    }, [mapNames, t]);

    const gameModeOptions = useMemo<SelectOption<string>[]>(() => [
        { value: ANY_OPTION_VALUE, label: t(Lang_TextType.TextType.B0776) },
        { value: String(GameModes_Constants.ModeId.Versus), label: Lang_Utils.getGameModeName(GameModes_Constants.ModeId.Versus) ?? "Versus" },
        { value: String(GameModes_Constants.ModeId.Free), label: Lang_Utils.getGameModeName(GameModes_Constants.ModeId.Free) ?? "Free" },
        { value: String(GameModes_Constants.ModeId.UnrankedMatch), label: Lang_Utils.getGameModeName(GameModes_Constants.ModeId.UnrankedMatch) ?? "Unranked" },
        { value: String(GameModes_Constants.ModeId.RankedMatch), label: Lang_Utils.getGameModeName(GameModes_Constants.ModeId.RankedMatch) ?? "Ranked" },
        { value: String(GameModes_Constants.ModeId.AutoTourney), label: Lang_Utils.getGameModeName(GameModes_Constants.ModeId.AutoTourney) ?? "Tourney" },
    ], [t]);

    const fogOptions = useMemo<SelectOption<string>[]>(() => [
        { value: ANY_OPTION_VALUE, label: t(Lang_TextType.TextType.B0776) },
        { value: "false", label: t(Lang_TextType.TextType.No) },
        { value: "true", label: t(Lang_TextType.TextType.Yes) },
    ], [t]);

    const titleText = `${t(Lang_TextType.TextType.B1076)} (${t(Lang_TextType.TextType.B0610)}: ${aggregated.rankedReplaysCount}, ${t(Lang_TextType.TextType.B0877)}: ${aggregated.allReplaysCount})`;

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="CommonCoStatisticsPanel"
            scope="route"
            layer={15}
            containerClassName="z-[32]"
            size="xl"
            mobileVariant="fullscreen"
            title={titleText}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            className={!isShortLandscape ? "h-[min(44rem,86dvh)]" : undefined}
            bodyClassName="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden"
            headerActions={(
                <>
                    <Button
                        type="button"
                        variant={filterExpanded ? "primary" : "ghost"}
                        size="icon"
                        data-co-stats-filter-toggle="true"
                        aria-expanded={filterExpanded}
                        aria-label={t(Lang_TextType.TextType.B0132)}
                        title={t(Lang_TextType.TextType.B0132)}
                        onClick={() => setFilterExpanded(prev => !prev)}
                        className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
                    >
                        <Filter className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t(Lang_TextType.TextType.B0143)}
                        title={t(Lang_TextType.TextType.B0143)}
                        onClick={() => {
                            UiBridges_AppUiBridge.showHelp({
                                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0903),
                            });
                        }}
                        className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
                    >
                        <HelpCircle className="size-4" aria-hidden="true" />
                    </Button>
                </>
            )}
            footer={(
                <>
                    {activeFilterCount > 0 && (
                        <Badge variant="gold" size="sm" numeric className="mr-auto">
                            {`${t(Lang_TextType.TextType.B0132)}: ${activeFilterCount}`}
                        </Badge>
                    )}
                    <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                </>
            )}
        >
            {filterExpanded && (
                <section
                    data-co-stats-inline-filters="true"
                    className="flex shrink-0 flex-col gap-2.5 rounded-panel border border-border-default bg-surface-1 p-3"
                >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <Select
                            label={t(Lang_TextType.TextType.B0225)}
                            value={filter.normalMapId != null ? String(filter.normalMapId) : ANY_OPTION_VALUE}
                            options={mapOptions}
                            onValueChange={val => {
                                updateFilter(draft => {
                                    draft.normalMapId = val === ANY_OPTION_VALUE ? null : Number(val);
                                });
                            }}
                        />
                        <Select
                            label={t(Lang_TextType.TextType.B0153)}
                            value={filter.gameMode != null ? String(filter.gameMode) : ANY_OPTION_VALUE}
                            options={gameModeOptions}
                            onValueChange={val => {
                                updateFilter(draft => {
                                    draft.gameMode = val === ANY_OPTION_VALUE ? null : (Number(val) as GameModes_Constants.ModeId);
                                });
                            }}
                        />
                        <Select
                            label={t(Lang_TextType.TextType.B0438)}
                            value={filter.hasFog == null ? ANY_OPTION_VALUE : (filter.hasFog ? "true" : "false")}
                            options={fogOptions}
                            onValueChange={val => {
                                updateFilter(draft => {
                                    draft.hasFog = val === ANY_OPTION_VALUE ? null : (val === "true");
                                });
                            }}
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <Input
                            label={t(Lang_TextType.TextType.B0611)}
                            type="text"
                            inputMode="numeric"
                            placeholder="6"
                            value={minTurnDraft}
                            onChange={event => {
                                const raw = event.target.value;
                                setMinTurnDraft(raw);
                                updateFilter(draft => {
                                    draft.minTurnIndex = _parseNullableInt(raw, 6, draft.maxTurnIndex ?? Turns_Constants.TurnIndex.MaxLimit);
                                });
                            }}
                        />
                        <Input
                            label={t(Lang_TextType.TextType.B0621)}
                            type="text"
                            inputMode="numeric"
                            placeholder={String(Turns_Constants.TurnIndex.MaxLimit)}
                            value={maxTurnDraft}
                            onChange={event => {
                                const raw = event.target.value;
                                setMaxTurnDraft(raw);
                                updateFilter(draft => {
                                    draft.maxTurnIndex = _parseNullableInt(raw, draft.minTurnIndex ?? 6, Turns_Constants.TurnIndex.MaxLimit);
                                });
                            }}
                        />
                        <Input
                            label={t(Lang_TextType.TextType.B0687)}
                            type="text"
                            inputMode="numeric"
                            placeholder="0"
                            value={minRankDraft}
                            onChange={event => {
                                const raw = event.target.value;
                                setMinRankDraft(raw);
                                updateFilter(draft => {
                                    draft.minRankScore = _parseNullableInt(raw, 0, draft.maxRankScore ?? 9999);
                                });
                            }}
                        />
                        <Input
                            label={t(Lang_TextType.TextType.B0863)}
                            type="text"
                            inputMode="numeric"
                            placeholder="9999"
                            value={maxRankDraft}
                            onChange={event => {
                                const raw = event.target.value;
                                setMaxRankDraft(raw);
                                updateFilter(draft => {
                                    draft.maxRankScore = _parseNullableInt(raw, draft.minRankScore ?? 0, 9999);
                                });
                            }}
                        />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-2">
                        <div className="flex flex-wrap items-center gap-4">
                            <Switch
                                checked={Boolean(filter.includeMirrorGame)}
                                label={t(Lang_TextType.TextType.B0941)}
                                onCheckedChange={checked => {
                                    updateFilter(draft => {
                                        draft.includeMirrorGame = checked;
                                    });
                                }}
                            />
                            <Switch
                                checked={Boolean(filter.showDeprecatedCo)}
                                label={t(Lang_TextType.TextType.B0948)}
                                onCheckedChange={checked => {
                                    updateFilter(draft => {
                                        draft.showDeprecatedCo = checked;
                                    });
                                }}
                            />
                        </div>
                        <div className="flex items-center gap-1.5">
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                leftIcon={<HelpCircle className="size-3.5" aria-hidden="true" />}
                                onClick={() => {
                                    UiBridges_AppUiBridge.showHelp({
                                        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0312),
                                    });
                                }}
                            >
                                {t(Lang_TextType.TextType.B0143)}
                            </Button>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                leftIcon={<RotateCcw className="size-3.5" aria-hidden="true" />}
                                onClick={handleResetFilter}
                            >
                                {t(Lang_TextType.TextType.B0391)}
                            </Button>
                        </div>
                    </div>
                </section>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
                {isLoading ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-12">
                        <Spinner size="md" label={t(Lang_TextType.TextType.A0040)} />
                        <span className="text-sm text-text-secondary">{t(Lang_TextType.TextType.A0040)}</span>
                    </div>
                ) : aggregated.rows.length === 0 ? (
                    <EmptyState title={t(Lang_TextType.TextType.B0278)} className="py-10" />
                ) : (
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        {aggregated.rows.map(row => {
                            const headKey = gameConfig != null ? Helpers_ImageSource.getCoHead(gameConfig, row.coId) : null;
                            const forceVars = VisualAssets_ColorTokens.getCoForceCssVars(row.force);
                            const borderStyle: CSSProperties | undefined = forceVars != null
                                ? {
                                    ...(forceVars as CSSProperties),
                                    borderLeftColor: "var(--tw-co-force-primary)",
                                }
                                : undefined;

                            return (
                                <button
                                    key={row.coId}
                                    type="button"
                                    data-co-stats-row={row.coId}
                                    style={borderStyle}
                                    onClick={() => {
                                        if (gameConfig != null) {
                                            void openPanelOrLegacy("CommonCoInfoPanel", {
                                                coId: row.coId,
                                                gameConfig,
                                            });
                                        }
                                    }}
                                    className="flex cursor-pointer flex-col gap-2 rounded-panel border border-border-default border-l-4 bg-surface-1 p-2.5 text-left transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                >
                                    <div className="flex items-center gap-2.5">
                                        {headKey != null && (
                                            <SpriteIcon
                                                spriteKey={headKey}
                                                width={36}
                                                height={36}
                                                pixelated={false}
                                                className="shrink-0 rounded-control border border-border-subtle bg-surface-0"
                                            />
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-sm font-semibold text-text-primary">{row.name}</div>
                                            <div className="tw-tabular font-mono text-[11px] text-text-muted">{`#${row.coId}`}</div>
                                        </div>
                                    </div>

                                    <table className="w-full border-collapse text-[11px]">
                                        <thead>
                                            <tr className="border-b border-border-subtle text-text-muted">
                                                <th className="py-0.5 text-left font-medium">#</th>
                                                <th className="py-0.5 text-right font-medium" colSpan={2}>{t(Lang_TextType.TextType.B1075)}</th>
                                                <th className="py-0.5 text-right font-medium" colSpan={2}>{t(Lang_TextType.TextType.B0120)}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="tw-tabular font-mono">
                                            <tr>
                                                <td className="py-0.5 font-sans text-text-secondary">{t(Lang_TextType.TextType.B1074)}</td>
                                                <td className="py-0.5 text-right text-text-primary">{row.rankedCount}</td>
                                                <td className="py-0.5 pl-1 text-right text-text-muted">{_pct(row.rankedCount, aggregated.rankedReplaysCount)}</td>
                                                <td className="py-0.5 pl-2 text-right text-text-primary">{row.allCount}</td>
                                                <td className="py-0.5 pl-1 text-right text-text-muted">{_pct(row.allCount, aggregated.allReplaysCount)}</td>
                                            </tr>
                                            <tr>
                                                <td className="py-0.5 font-sans text-text-secondary">{t(Lang_TextType.TextType.B0606)}</td>
                                                <td className="py-0.5 text-right text-text-primary">{row.rankedBan}</td>
                                                <td className="py-0.5 pl-1 text-right text-text-muted">{_pct(row.rankedBan, aggregated.rankedReplaysCount)}</td>
                                                <td className="py-0.5 pl-2 text-right text-text-muted">--</td>
                                                <td className="py-0.5 pl-1 text-right text-text-muted">--</td>
                                            </tr>
                                            <tr>
                                                <td className="py-0.5 font-sans text-text-secondary">{t(Lang_TextType.TextType.B0550)}</td>
                                                <td className="py-0.5 text-right text-status-success">{row.rankedWin}</td>
                                                <td className="py-0.5 pl-1 text-right text-text-muted">{_pct(row.rankedWin, row.rankedCount)}</td>
                                                <td className="py-0.5 pl-2 text-right text-status-success">{row.allWin}</td>
                                                <td className="py-0.5 pl-1 text-right text-text-muted">{_pct(row.allWin, row.allCount)}</td>
                                            </tr>
                                            <tr>
                                                <td className="py-0.5 font-sans text-text-secondary">{t(Lang_TextType.TextType.B0551)}</td>
                                                <td className="py-0.5 text-right text-status-error">{row.rankedLose}</td>
                                                <td className="py-0.5 pl-1 text-right text-text-muted">{_pct(row.rankedLose, row.rankedCount)}</td>
                                                <td className="py-0.5 pl-2 text-right text-status-error">{row.allLose}</td>
                                                <td className="py-0.5 pl-1 text-right text-text-muted">{_pct(row.allLose, row.allCount)}</td>
                                            </tr>
                                            <tr>
                                                <td className="py-0.5 font-sans text-text-secondary">{t(Lang_TextType.TextType.B0552)}</td>
                                                <td className="py-0.5 text-right text-text-secondary">{row.rankedDraw}</td>
                                                <td className="py-0.5 pl-1 text-right text-text-muted">{_pct(row.rankedDraw, row.rankedCount)}</td>
                                                <td className="py-0.5 pl-2 text-right text-text-secondary">{row.allDraw}</td>
                                                <td className="py-0.5 pl-1 text-right text-text-muted">{_pct(row.allDraw, row.allCount)}</td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        </AdaptiveOverlay>
    );
}
