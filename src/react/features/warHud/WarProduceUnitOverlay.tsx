import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Info } from "lucide-react";
import {
    ActionPlanners_States_Idle,
    ActionPlanners_States_RequestingPlayerProduceUnit,
    AppSessions_NavigationStore,
    type AuxiliaryTypes_GridIndex,
    type BaseWar_Model_War,
    Helpers_Misc,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Notifications_Dispatcher,
    Numbers_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    UiBridges_AppUiBridge,
    UiBridges_CanvasSurfaceBridge,
    type UiBridges_PanelOpenDataMap,
    Units_Constants,
    Units_Unit,
    Units_Utils_Common,
    Units_Utils_Serialization,
} from "../../../internal.ts";
import type { UnitProductionPermissions } from "../../../proto/schema/CommonProto/Config/CoSkillCfg/Persistent/SelfTileCommonAttributes/UnitProductionPermissions.ts";
import { openPanelOrLegacy } from "../../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { EmptyState } from "../../primitives/EmptyState.tsx";
import { getOverlayHeaderActionButtonClassName } from "../../primitives/OverlayChrome.tsx";
import { cn } from "../../utils/cn.ts";
import { UnitSprite } from "../profile/GameSprites.tsx";
import { LiveUnitSprite } from "./WarLiveSprites.tsx";

const _canvasSurfaceStoreAdapter = {
    getSnapshot: () => UiBridges_CanvasSurfaceBridge.getSnapshot(),
    subscribe: (listener: UiBridges_CanvasSurfaceBridge.CanvasSurfaceListener) => (
        UiBridges_CanvasSurfaceBridge.subscribe(listener)
    ),
};

interface ProduceUnitItem {
    readonly unitType: number;
    readonly unit: Units_Unit.Unit | null;
    readonly unitName: string;
    readonly minCost: number;
    readonly baseCost: number;
    readonly costModifier: number;
    readonly currentFund: number;
    readonly gridIndex: AuxiliaryTypes_GridIndex.GridIndex;
    readonly playerIndex: number;
    readonly unitProductionSkillCfg: UnitProductionPermissions | null;
}

export interface WarProduceUnitOverlayProps {
    readonly openData: UiBridges_PanelOpenDataMap.PanelOpenData<"BwProduceUnitPanel"> | null;
    readonly revision: number;
    readonly spriteSyncRevision: number;
    readonly onManualClose?: () => void;
}

function _isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
        return false;
    }
    if (target.isContentEditable) {
        return true;
    }
    const tag = target.tagName;
    if ((tag === "INPUT") || (tag === "TEXTAREA") || (tag === "SELECT")) {
        return true;
    }
    return target.closest("[contenteditable='true'], [role='textbox'], [role='combobox'], [role='listbox']") != null;
}

function _buildProduceList(
    war: BaseWar_Model_War.War,
    gridIndex: AuxiliaryTypes_GridIndex.GridIndex,
): ProduceUnitItem[] {
    const actionPlanner = war.getActionPlanner();
    if (actionPlanner == null) {
        return [];
    }

    const gameConfig = war.getGcData();
    const tile = war.getTileMap().getTile(gridIndex);
    const player = tile.getPlayer();
    const currentFund = player.getFund();
    const playerIndex = player.getPlayerIndex();
    const skillCfg = tile.getEffectiveSelfUnitProductionSkillCfg?.(playerIndex) ?? null;
    const minNormalizedHp = skillCfg
        ? Units_Utils_Common.getNormalizedHp(skillCfg.getHpLowerLimit())
        : Units_Utils_Common.getNormalizedHp(Units_Constants.Hp.MaxHp);
    const producibleUnitTypes = tile.getProducibleUnitTypeArrayForPlayer?.(playerIndex) ?? [];

    const items: ProduceUnitItem[] = [];
    for (const unitType of producibleUnitTypes) {
        let unit: Units_Unit.Unit | null;
        try {
            const instance = new Units_Unit.Unit(false);
            instance.init(
                Units_Utils_Serialization.createDefault({
                    gridIndex: gridIndex.getXY(),
                    unitId: -1,
                    unitTypeId: unitType,
                    playerIndex,
                    gcData: gameConfig,
                }),
                gameConfig,
            );
            instance.startRunning(war);
            unit = instance;
        } catch {
            unit = null;
        }

        const costModifier = player.getUnitCostModifier(unitType);
        const cfgCost = Helpers_Misc.getExisted(gameConfig.getUnitTemplateCfg(unitType)?.getProductionCost());
        const baseCost = Math.max(0, cfgCost + player.getUnitCostOffset(unitType));
        const minCost = skillCfg
            ? Math.floor(baseCost * costModifier * minNormalizedHp * skillCfg.getCostMultiplierPct() / Units_Constants.Hp.Normalizer / 100)
            : Math.floor(baseCost * costModifier);

        items.push({
            unitType,
            unit,
            unitName: Lang_Utils.getUnitName(unitType, gameConfig) ?? Lang_Constants.UndefinedError,
            minCost,
            baseCost,
            costModifier,
            currentFund,
            gridIndex,
            playerIndex,
            unitProductionSkillCfg: skillCfg,
        });
    }

    return items.sort((a, b) => a.unitType - b.unitType);
}

function _getGridColumns(mode: ReturnType<typeof useViewportMode>["mode"]): number {
    if (mode === "mobilePortrait") {
        return 2;
    }
    if ((mode === "tablet") || (mode === "mobileLandscapeShort")) {
        return 3;
    }
    return 4;
}

export function WarProduceUnitOverlay({
    openData,
    revision,
    spriteSyncRevision,
    onManualClose,
}: WarProduceUnitOverlayProps) {
    const { t, languageType } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const isOpen = openData != null;

    const hasLegacyModal = useExternalStoreSelector(
        _canvasSurfaceStoreAdapter,
        s => s.activeLegacyModalPanelIds.length > 0,
    );

    const [selectedUnitType, setSelectedUnitType] = useState<number | null>(null);
    const [fundRevision, setFundRevision] = useState(0);
    const gridRef = useRef<HTMLDivElement | null>(null);
    const wasOpenRef = useRef(false);
    void spriteSyncRevision;

    // Emit BwProduceUnitPanelOpened / BwProduceUnitPanelClosed for legacy/listener parity.
    useEffect(() => {
        if (isOpen && (!wasOpenRef.current)) {
            wasOpenRef.current = true;
            Notifications_Dispatcher.dispatch("BwProduceUnitPanelOpened");
            return;
        }
        if ((!isOpen) && wasOpenRef.current) {
            wasOpenRef.current = false;
            Notifications_Dispatcher.dispatch("BwProduceUnitPanelClosed");
        }
    }, [isOpen]);

    useEffect(() => {
        return () => {
            if (wasOpenRef.current) {
                wasOpenRef.current = false;
                Notifications_Dispatcher.dispatch("BwProduceUnitPanelClosed");
            }
        };
    }, []);

    // Refresh fund display when player fund changes.
    useEffect(() => {
        if (!isOpen) {
            return;
        }
        return Notifications_Dispatcher.addEventListener("BwPlayerFundChanged", () => {
            setFundRevision(prev => prev + 1);
        });
    }, [isOpen]);

    const war = openData?.war ?? null;
    const gridIndex = openData?.gridIndex ?? null;

    const items = useMemo<readonly ProduceUnitItem[]>(() => {
        void languageType;
        void revision;
        void fundRevision;
        if ((war == null) || (gridIndex == null)) {
            return [];
        }
        return _buildProduceList(war, gridIndex);
    }, [war, gridIndex, languageType, revision, fundRevision]);

    useEffect(() => {
        setSelectedUnitType(null);
    }, [isOpen, revision]);

    const selectedIndex = useMemo(() => {
        if (items.length === 0) {
            return -1;
        }
        const idx = items.findIndex(item => item.unitType === selectedUnitType);
        return idx >= 0 ? idx : 0;
    }, [items, selectedUnitType]);

    const selectedItem = selectedIndex >= 0 ? items[selectedIndex] ?? null : null;

    const handleCloseToIdle = useCallback((): void => {
        const actionPlanner = war?.getActionPlanner();
        if ((actionPlanner != null) && (!actionPlanner.checkIsStateRequesting())) {
            ActionPlanners_States_Idle.Idle.getInstance().apply(actionPlanner);
        }
        onManualClose?.();
    }, [war, onManualClose]);

    const handleProduce = useCallback((item: ProduceUnitItem | null): void => {
        if ((item == null) || (war == null)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
            return;
        }

        const currentFund = war.getPlayerInTurn().getFund();
        if (currentFund < item.minCost) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.B0053));
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
            return;
        }

        const actionPlanner = war.getActionPlanner();
        if ((actionPlanner == null) || actionPlanner.checkIsStateRequesting()) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
            return;
        }

        const playerIndex = war.getPlayerInTurn().getPlayerIndex();
        const currentUnitsCount = war.getUnitMap().countAllUnitsForPlayer?.(playerIndex) ?? 0;
        const maxUnitsCount = war.getCommonSettingManager()
            ?.getInstanceWarRule()
            ?.getWarRuleCommonData()
            ?.getPlayerRuleList()
            ?.find(v => v.getPlayerIndex() === playerIndex)
            ?.getMaxUnitsCount();
        if ((maxUnitsCount != null) && (currentUnitsCount >= maxUnitsCount)) {
            UiBridges_AppUiBridge.showToast(
                Lang_Utils.getFormattedText(Lang_TextType.TextType.F0266, currentUnitsCount, maxUnitsCount),
            );
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        const skillCfg = item.unitProductionSkillCfg;
        if (skillCfg == null) {
            ActionPlanners_States_RequestingPlayerProduceUnit.RequestingPlayerProduceUnit
                .getInstance()
                .doApplyOnChooseAction(actionPlanner, item.gridIndex, item.unitType, Units_Constants.Hp.MaxHp);
            return;
        }

        const rawMinHp = skillCfg.getHpLowerLimit();
        const rawMaxHp = skillCfg.getHpUpperLimit();
        if (rawMinHp === rawMaxHp) {
            ActionPlanners_States_RequestingPlayerProduceUnit.RequestingPlayerProduceUnit
                .getInstance()
                .doApplyOnChooseAction(actionPlanner, item.gridIndex, item.unitType, rawMinHp);
            return;
        }

        const normalizer = Units_Constants.Hp.Normalizer;
        const fullHpCost = item.baseCost * item.costModifier * skillCfg.getCostMultiplierPct() / 100;
        const maxHp = fullHpCost > 0
            ? Math.min(
                rawMaxHp,
                Math.floor(currentFund * Units_Constants.Hp.MaxHp / fullHpCost / normalizer) * normalizer,
            )
            : rawMaxHp;

        UiBridges_AppUiBridge.inputInteger({
            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.Hp),
            currentValue: maxHp,
            maxValue: maxHp,
            minValue: rawMinHp,
            callback: value => {
                ActionPlanners_States_RequestingPlayerProduceUnit.RequestingPlayerProduceUnit
                    .getInstance()
                    .doApplyOnChooseAction(actionPlanner, item.gridIndex, item.unitType, value);
            },
        });
    }, [war]);

    const handleOpenDamageChart = (): void => {
        if (war == null) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        void openPanelOrLegacy("CommonDamageChartPanel", {
            gameConfig: war.getGcData(),
        });
    };

    const handleOpenUnitDetail = (): void => {
        if (selectedItem?.unit == null) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        void openPanelOrLegacy("BwUnitDetailPanel", {
            unit: selectedItem.unit,
            canDelete: false,
        });
    };

    const columns = _getGridColumns(mode);
    const itemsRef = useRef(items);
    itemsRef.current = items;
    const selectedIndexRef = useRef(selectedIndex);
    selectedIndexRef.current = selectedIndex;
    const columnsRef = useRef(columns);
    columnsRef.current = columns;

    useEffect(() => {
        if ((!isOpen) || (typeof window === "undefined")) {
            return;
        }
        const onKeyDown = (event: KeyboardEvent): void => {
            if (
                event.defaultPrevented
                || event.isComposing
                || event.ctrlKey
                || event.altKey
                || event.metaKey
                || _isEditableTarget(event.target)
            ) {
                return;
            }
            if (UiBridges_CanvasSurfaceBridge.getSnapshot().activeLegacyModalPanelIds.length > 0) {
                return;
            }
            if (AppSessions_NavigationStore.getOverlayStack().some(entry => entry.blocking && (entry.panelId !== "BwProduceUnitPanel"))) {
                return;
            }
            const top = AppSessions_NavigationStore.getOverlayStack().slice(-1)[0] ?? null;
            if (top?.panelId !== "BwProduceUnitPanel") {
                return;
            }
            // Note: BwProduceUnitPanel itself acquires a modal blocker via AdaptiveOverlay/useModalBlocker,
            // so do NOT gate on Keyboard_KbManager.isBlocked() here; instead gate on editable target and top overlay!

            const key = event.key;
            const upper = key.toUpperCase();
            if (upper === "K") {
                event.preventDefault();
                handleCloseToIdle();
                return;
            }

            const list = itemsRef.current;
            const idx = selectedIndexRef.current;
            if ((upper === "J") || (key === "Enter")) {
                if ((key === "Enter") && (event.target instanceof HTMLElement) && (event.target.closest("button, a, [role='button']") != null)) {
                    return;
                }
                event.preventDefault();
                handleProduce(idx >= 0 ? (list[idx] ?? null) : null);
                return;
            }

            let offsetX = 0;
            let offsetY = 0;
            if ((upper === "A") || (key === "ArrowLeft")) {
                offsetX = -1;
            } else if ((upper === "D") || (key === "ArrowRight")) {
                offsetX = 1;
            } else if ((upper === "W") || (key === "ArrowUp")) {
                offsetY = -1;
            } else if ((upper === "S") || (key === "ArrowDown")) {
                offsetY = 1;
            } else {
                return;
            }

            if ((list.length === 0) || (idx < 0)) {
                return;
            }
            event.preventDefault();
            const cols = columnsRef.current;
            const rows = Math.ceil(list.length / cols);
            const currentX = idx % cols;
            const currentY = Math.floor(idx / cols);
            const newX = Numbers_Utils.getValueInRange({
                minValue: 0,
                maxValue: cols - 1,
                rawValue: currentX + offsetX,
            });
            const newY = Numbers_Utils.getValueInRange({
                minValue: 0,
                maxValue: rows - 1,
                rawValue: currentY + offsetY,
            });
            const newIndex = Numbers_Utils.getValueInRange({
                minValue: 0,
                maxValue: list.length - 1,
                rawValue: newX + newY * cols,
            });
            if (newIndex !== idx) {
                setSelectedUnitType(list[newIndex]?.unitType ?? null);
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.CursorMove01);
            }
        };

        window.addEventListener("keydown", onKeyDown, false);
        return () => {
            window.removeEventListener("keydown", onKeyDown, false);
        };
    }, [isOpen, handleCloseToIdle, handleProduce]);

    useEffect(() => {
        if ((!isOpen) || (selectedItem == null)) {
            return;
        }
        const el = gridRef.current?.querySelector<HTMLElement>(`[data-produce-unit-type="${selectedItem.unitType}"]`);
        el?.scrollIntoView?.({ block: "nearest" });
    }, [isOpen, selectedItem]);

    const currentFund = war?.getPlayerInTurn().getFund() ?? 0;
    const fundTitle = Lang_Utils.getFormattedText(
        Lang_TextType.TextType.F0138,
        t(Lang_TextType.TextType.Fund),
    );
    const remainingText = selectedItem != null
        ? `${currentFund} - ${selectedItem.minCost} = ${currentFund - selectedItem.minCost}`
        : "--";

    return (
        <AdaptiveOverlay
            open={isOpen}
            onClose={handleCloseToIdle}
            panelId="BwProduceUnitPanel"
            desktopVariant="modal"
            mobileVariant="sheet"
            size="xl"
            scope="route"
            layer={0}
            blocking={!hasLegacyModal}
            containerClassName={cn(
                "z-30",
                hasLegacyModal && "invisible pointer-events-none",
            )}
            dismissibleByEscape
            closeOnScrimClick
            showCloseButton
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            title={t(Lang_TextType.TextType.B0954)}
            headerActions={(
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-produce-unit-chart-btn="true"
                    leftIcon={<BarChart3 className="size-3.5" aria-hidden="true" />}
                    onClick={handleOpenDamageChart}
                    className={getOverlayHeaderActionButtonClassName(isShortLandscape)}
                >
                    {t(Lang_TextType.TextType.B0334)}
                </Button>
            )}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div
                        data-produce-unit-fund="true"
                        className="flex min-w-0 items-baseline gap-1.5 text-xs"
                    >
                        <span className="text-text-secondary">{fundTitle}</span>
                        <span
                            className={cn(
                                "tw-tabular font-mono text-sm font-semibold",
                                (selectedItem != null) && (currentFund < selectedItem.minCost)
                                    ? "text-status-error"
                                    : "text-accent-gold",
                            )}
                        >
                            {remainingText}
                        </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            size="md"
                            data-produce-unit-detail-btn="true"
                            disabled={selectedItem?.unit == null}
                            leftIcon={<Info className="size-3.5" aria-hidden="true" />}
                            onClick={handleOpenUnitDetail}
                        >
                            {t(Lang_TextType.TextType.B0267)}
                        </Button>
                        <Button
                            type="button"
                            variant="primary"
                            size="md"
                            data-produce-unit-confirm-btn="true"
                            disabled={selectedItem == null}
                            onClick={() => handleProduce(selectedItem)}
                        >
                            <span className="inline-flex items-center gap-1.5">
                                <span>{t(Lang_TextType.TextType.B0691)}</span>
                                <kbd className="tw-desktop-shortcut items-center rounded border border-accent-primary-text/30 bg-surface-0/25 px-1 py-0.5 font-mono text-[11px] leading-none">
                                    J
                                </kbd>
                            </span>
                        </Button>
                    </div>
                </div>
            )}
        >
            {items.length === 0 ? (
                <EmptyState title={t(Lang_TextType.TextType.B0896)} />
            ) : (
                <div
                    ref={gridRef}
                    data-produce-unit-grid="true"
                    className={cn(
                        "grid gap-2",
                        mode === "mobilePortrait"
                            ? "grid-cols-2"
                            : ((mode === "tablet") || isShortLandscape)
                                ? "grid-cols-3"
                                : "grid-cols-4",
                    )}
                >
                    {items.map(item => {
                        const isSelected = item.unitType === selectedItem?.unitType;
                        const isAffordable = currentFund >= item.minCost;
                        return (
                            <div
                                key={item.unitType}
                                role="button"
                                tabIndex={0}
                                data-produce-unit-type={item.unitType}
                                data-selected={isSelected ? "true" : "false"}
                                data-affordable={isAffordable ? "true" : "false"}
                                onClick={() => {
                                    if (!isSelected) {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        setSelectedUnitType(item.unitType);
                                    } else {
                                        handleProduce(item);
                                    }
                                }}
                                onKeyDown={event => {
                                    if ((event.key === "Enter") || (event.key === " ")) {
                                        event.preventDefault();
                                        if (!isSelected) {
                                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                            setSelectedUnitType(item.unitType);
                                        } else {
                                            handleProduce(item);
                                        }
                                    }
                                }}
                                className={cn(
                                    "flex min-h-14 cursor-pointer items-center gap-2 rounded-control border p-2 text-left select-none",
                                    "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                    isSelected
                                        ? "border-accent-gold-border bg-accent-gold-subtle"
                                        : "border-border-subtle bg-surface-2 hover:border-border-strong",
                                    !isAffordable && "opacity-60",
                                )}
                            >
                                {(item.unit != null) && (war != null) ? (
                                    <LiveUnitSprite unit={item.unit} war={war} size={28} />
                                ) : (
                                    <UnitSprite
                                        unitTypeId={item.unitType}
                                        playerIndex={item.playerIndex}
                                        size={28}
                                    />
                                )}
                                <div className="flex min-w-0 flex-1 flex-col leading-tight">
                                    <span className="break-words text-xs font-medium text-text-primary">
                                        {item.unitName}
                                    </span>
                                    <span
                                        className={cn(
                                            "tw-tabular mt-0.5 font-mono text-xs font-semibold",
                                            isAffordable ? "text-accent-gold" : "text-text-muted",
                                        )}
                                    >
                                        {`${item.minCost}G`}
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </AdaptiveOverlay>
    );
}
