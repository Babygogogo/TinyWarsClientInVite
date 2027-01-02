import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { BarChart3, ChevronLeft, ChevronRight, Crosshair, Fuel, Heart, Package } from "lucide-react";
import {
    ForceSkins_Utils,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    MultiPlayerWar_Model_MpwModel,
    MultiPlayerWar_Model_MpwWar,
    Notifications_Dispatcher,
    ReplayWar_Model_RwWar,
    ReplayWar_Model_RwWarBase,
    UiBridges_AppUiBridge,
    Units_Constants,
    Visibilities_Utils,
    VisualAssets_ColorTokens,
    type Notifications_Mapping,
    type UiBridges_PanelOpenDataMap,
    type Units_Unit,
} from "../../../internal.ts";
import { openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState } from "../../primitives/EmptyState.tsx";
import { Select, type SelectOption } from "../../primitives/Select.tsx";
import { cn } from "../../utils/cn.ts";
import { LiveTileSprite, LiveUnitSprite } from "../profile/GameSprites.tsx";
import { WAR_DIALOG_Z_PICKER, WarDialogOverlay } from "./WarDialogOverlay.tsx";

const ALL_UNIT_TYPES_VALUE = -1;

export interface UnitListModalProps {
    readonly openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwUnitListPanel">;
    readonly onClose: () => void;
}

export function UnitListModal({ openData, onClose }: UnitListModalProps) {
    const { t, languageType } = useLang();
    const { war, callbackForMoveCursor, callbackForSelectUnit } = openData;

    const [playerIndex, setPlayerIndex] = useState<number>(() => war.getPlayerIndexInTurn());
    const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
    const [filterUnitType, setFilterUnitType] = useState<number>(ALL_UNIT_TYPES_VALUE);
    const [revision, setRevision] = useState(0);
    void languageType;
    void revision;

    useEffect(() => {
        return Notifications_Dispatcher.addEventListeners(
            [
                {
                    type: "ActionPlannerStateSet",
                    callback: (data: Notifications_Mapping.Mapping["ActionPlannerStateSet"]) => {
                        if ((data.war === war) && (data.prevStateId !== data.stateId)) {
                            setRevision(prev => prev + 1);
                        }
                    },
                },
                {
                    type: "BwBoardViewTransformChanged",
                    callback: (data: Notifications_Mapping.Mapping["BwBoardViewTransformChanged"]) => {
                        if (data.war === war) {
                            setRevision(prev => prev + 1);
                        }
                    },
                },
            ],
            null,
        );
    }, [war]);

    const gcData = war.getGcData();

    const allUnitsForPlayer = useMemo<readonly Units_Unit.Unit[]>(() => {
        void revision;
        const unitMap = war.getUnitMap();
        const watcherTeams = war.getPlayerManager().getWatcherTeamIndexesForSelf();
        const list: Units_Unit.Unit[] = [];
        for (const unit of Visibilities_Utils.getAllUnitsOnMapVisibleToTeams(war, watcherTeams)) {
            if (unit.getPlayerIndex() === playerIndex) {
                list.push(unit);
                for (const loaded of unitMap.getUnitsLoadedByLoader(unit, true)) {
                    list.push(loaded);
                }
            }
        }
        return list.sort((a, b) => {
            const idleA = a.getActionState() === Units_Constants.ActionStateId.Idle;
            const idleB = b.getActionState() === Units_Constants.ActionStateId.Idle;
            if (idleA && !idleB) {
                return -1;
            }
            if (!idleA && idleB) {
                return 1;
            }
            return a.getUnitTypeId() - b.getUnitTypeId();
        });
    }, [war, playerIndex, revision]);

    const unitTypeOptions = useMemo<SelectOption<number>[]>(() => {
        const types = Array.from(new Set(allUnitsForPlayer.map(u => u.getUnitTypeId()))).sort((a, b) => a - b);
        return [
            { value: ALL_UNIT_TYPES_VALUE, label: t(Lang_TextType.TextType.B0776) },
            ...types.map(typeId => ({
                value: typeId,
                label: Lang_Utils.getUnitName(typeId, gcData) ?? Lang_Constants.UndefinedError,
            })),
        ];
    }, [allUnitsForPlayer, gcData, languageType, t]);

    const filteredUnits = useMemo(() => (
        filterUnitType === ALL_UNIT_TYPES_VALUE
            ? allUnitsForPlayer
            : allUnitsForPlayer.filter(u => u.getUnitTypeId() === filterUnitType)
    ), [allUnitsForPlayer, filterUnitType]);

    const totalValue = useMemo(() => {
        let sum = 0;
        for (const unit of filteredUnits) {
            sum += unit.getProductionFinalCost() * unit.getNormalizedCurrentHp() / unit.getNormalizedMaxHp();
        }
        return Math.floor(sum);
    }, [filteredUnits]);

    const alivePlayerIndexes = useMemo(() => {
        const count = war.getPlayersCountUnneutral();
        const indexes: number[] = [];
        for (let idx = 1; idx <= count; ++idx) {
            indexes.push(idx);
        }
        return indexes;
    }, [war, revision]);

    const skinId = ForceSkins_Utils.getFinalSkinId(war, playerIndex);
    const skinVars = VisualAssets_ColorTokens.getForceSkinCssVars(skinId);
    const showStatsBtn = (war instanceof ReplayWar_Model_RwWarBase.RwWarBase) || (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar);

    const handleOpenStatistics = async (): Promise<void> => {
        if (war instanceof ReplayWar_Model_RwWar.RwWar) {
            void openPanelOrLegacyUnsafe("BwUnitStatisticsPanel", {
                war,
                infoArray: war.getWarStatisticsManager().getUnitStatisticsInfoArrayForFullReplay(),
            });
            return;
        }
        const warId = war.getWarId();
        if (warId != null) {
            const info = await MultiPlayerWar_Model_MpwModel.getUnitStatistics(warId);
            if (info == null) {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
                return;
            }
            void openPanelOrLegacyUnsafe("BwUnitStatisticsPanel", {
                war,
                infoArray: info.getInfoArray(),
            });
            return;
        }
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
    };

    const handleUnitRowClick = (unit: Units_Unit.Unit): void => {
        const unitId = unit.getUnitId();
        if (selectedUnitId === unitId) {
            callbackForSelectUnit(unit);
            return;
        }
        setSelectedUnitId(unitId);
        callbackForMoveCursor(unit);
    };

    const tileMap = war.getTileMap();

    return (
        <WarDialogOverlay
            open
            onClose={onClose}
            panelId="BwUnitListPanel"
            desktopVariant="drawer"
            mobileVariant="sheet"
            zClassName={WAR_DIALOG_Z_PICKER}
            title={t(Lang_TextType.TextType.B0152)}
            bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
            footer={(
                <div className="flex w-full items-center justify-between gap-2">
                    {showStatsBtn ? (
                        <Button
                            type="button"
                            variant="secondary"
                            data-unit-list-stats-btn="true"
                            leftIcon={<BarChart3 className="size-4 shrink-0" aria-hidden="true" />}
                            onClick={() => {
                                void handleOpenStatistics();
                            }}
                        >
                            {t(Lang_TextType.TextType.B0876)}
                        </Button>
                    ) : <span />}
                    <Button type="button" variant="primary" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                </div>
            )}
        >
            {/* Pinned header controls */}
            <div className="flex shrink-0 flex-col gap-2 border-b border-border-subtle bg-surface-2 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-unit-list-prev-player="true"
                            aria-label={t(Lang_TextType.TextType.B1029)}
                            onClick={() => {
                                setPlayerIndex(war.getTurnManager().getPreviousAlivePlayerIndex(playerIndex));
                                setSelectedUnitId(null);
                                setFilterUnitType(ALL_UNIT_TYPES_VALUE);
                            }}
                        >
                            <ChevronLeft className="size-4" aria-hidden="true" />
                        </Button>
                        <span
                            style={{ ...skinVars, borderColor: "var(--tw-skin-border)" }}
                            data-unit-list-player={`P${playerIndex}`}
                            className="rounded-control border-l-[3px] border bg-surface-3 px-2.5 py-1 font-mono text-xs font-semibold text-text-primary"
                        >
                            {`${t(Lang_TextType.TextType.B0031)} P${playerIndex}`}
                        </span>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-unit-list-next-player="true"
                            aria-label={t(Lang_TextType.TextType.B1030)}
                            onClick={() => {
                                setPlayerIndex(war.getTurnManager().getNextAlivePlayerIndex(playerIndex));
                                setSelectedUnitId(null);
                                setFilterUnitType(ALL_UNIT_TYPES_VALUE);
                            }}
                        >
                            <ChevronRight className="size-4" aria-hidden="true" />
                        </Button>
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                        <span className="text-text-muted">{t(Lang_TextType.TextType.B0160)}:</span>
                        <span data-unit-list-count="true" className="tw-tabular font-mono font-semibold text-text-primary">
                            {filteredUnits.length}
                        </span>
                        <span className="text-text-muted">{t(Lang_TextType.TextType.B0161)}:</span>
                        <span data-unit-list-value="true" className="tw-tabular font-mono font-semibold text-accent-gold">
                            {totalValue}
                        </span>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
                        {alivePlayerIndexes.map(idx => {
                            const chipSkinVars = VisualAssets_ColorTokens.getForceSkinCssVars(ForceSkins_Utils.getFinalSkinId(war, idx));
                            const active = idx === playerIndex;
                            return (
                                <button
                                    key={idx}
                                    type="button"
                                    style={chipSkinVars as CSSProperties}
                                    onClick={() => {
                                        setPlayerIndex(idx);
                                        setSelectedUnitId(null);
                                        setFilterUnitType(ALL_UNIT_TYPES_VALUE);
                                    }}
                                    className={cn(
                                        "shrink-0 cursor-pointer rounded-control border border-l-[3px] px-2 py-0.5 font-mono text-xs font-semibold",
                                        active
                                            ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                            : "border-border-subtle bg-surface-3 text-text-secondary hover:border-border-strong",
                                    )}
                                >
                                    {`P${idx}`}
                                </button>
                            );
                        })}
                    </div>
                    <div className="w-36 shrink-0">
                        <Select<number>
                            value={filterUnitType}
                            onValueChange={val => {
                                setFilterUnitType(val);
                                setSelectedUnitId(null);
                            }}
                            options={unitTypeOptions}
                            aria-label={t(Lang_TextType.TextType.Units)}
                            panelId="BwUnitListFilterSelect"
                        />
                    </div>
                </div>
            </div>

            {/* Bounded scrollable list */}
            <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
                {filteredUnits.length === 0 ? (
                    <EmptyState title={t(Lang_TextType.TextType.B1289)} />
                ) : (
                    <div className="flex flex-col gap-1.5">
                        {filteredUnits.map(unit => {
                            const unitId = unit.getUnitId();
                            const isSelected = selectedUnitId === unitId;
                            const isIdle = unit.getActionState() === Units_Constants.ActionStateId.Idle;
                            const tile = tileMap.getTile(unit.getGridIndex());
                            const buildMat = unit.getCurrentBuildMaterial();
                            const prodMat = unit.getCurrentProduceMaterial();
                            const flare = unit.getFlareCurrentAmmo();
                            const ammo = unit.getPrimaryWeaponCurrentAmmo();
                            const thirdValue = buildMat ?? prodMat ?? flare ?? ammo;

                            return (
                                <div
                                    key={unitId}
                                    role="button"
                                    tabIndex={0}
                                    data-unit-list-item={unitId}
                                    data-selected={isSelected ? "true" : "false"}
                                    onClick={() => handleUnitRowClick(unit)}
                                    onKeyDown={event => {
                                        if ((event.key === "Enter") || (event.key === " ")) {
                                            event.preventDefault();
                                            handleUnitRowClick(unit);
                                        }
                                    }}
                                    className={cn(
                                        "flex cursor-pointer items-center gap-2 rounded-control border px-2.5 py-2 text-xs transition-colors duration-[var(--tw-duration-fast)]",
                                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                        isSelected
                                            ? "border-accent-gold-border bg-accent-gold-subtle"
                                            : "border-border-subtle bg-surface-2 hover:border-border-strong",
                                        !isIdle && "opacity-75",
                                    )}
                                >
                                    <div className="flex shrink-0 items-center gap-1">
                                        <LiveTileSprite tile={tile} war={war} size={24} />
                                        <LiveUnitSprite unit={unit} war={war} size={26} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-baseline justify-between gap-2">
                                            <span className="truncate font-semibold text-text-primary">
                                                {Lang_Utils.getUnitName(unit.getUnitTypeId(), gcData) ?? Lang_Constants.UndefinedError}
                                            </span>
                                            <span className="tw-tabular shrink-0 font-mono text-text-muted">
                                                {`x${unit.getGridX()} y${unit.getGridY()}`}
                                            </span>
                                        </div>
                                        <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-xs text-text-secondary">
                                            <span className="tw-tabular inline-flex items-center gap-0.5">
                                                <Heart className="size-3 text-status-error" aria-hidden="true" />
                                                {unit.getCurrentHp()}
                                            </span>
                                            <span className="tw-tabular inline-flex items-center gap-0.5">
                                                <Fuel className="size-3 text-accent-gold" aria-hidden="true" />
                                                {unit.getCurrentFuel()}
                                            </span>
                                            {thirdValue != null && (
                                                <span className="tw-tabular inline-flex items-center gap-0.5">
                                                    <Package className="size-3 text-focus-ring" aria-hidden="true" />
                                                    {thirdValue}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <Button
                                        type="button"
                                        variant={isSelected ? "primary" : "ghost"}
                                        size="icon"
                                        data-unit-list-select-btn={unitId}
                                        aria-label={t(Lang_TextType.TextType.B0258)}
                                        onClick={event => {
                                            event.stopPropagation();
                                            callbackForSelectUnit(unit);
                                        }}
                                        className="size-8 shrink-0"
                                    >
                                        <Crosshair className="size-4" aria-hidden="true" />
                                    </Button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </WarDialogOverlay>
    );
}
