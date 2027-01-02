import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import {
    type GameConfigs_GameConfig,
    GameVersions_Constants,
    Helpers_AppEnv,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Units_Constants,
} from "../../../internal.ts";
import { openPanelOrLegacy } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { getOverlayHeaderActionButtonClassName } from "../../primitives/OverlayChrome.tsx";
import { Select, type SelectOption } from "../../primitives/Select.tsx";
import { cn } from "../../utils/cn.ts";
import { ChartStatCard } from "./ChartStatCard.tsx";
import { TileSprite, UnitSprite } from "./GameSprites.tsx";
import { ModalItemStepper, useModalStepperShortcuts } from "./ModalItemStepper.tsx";

export interface DamageChartModalProps {
    readonly open: boolean;
    readonly gameConfig: GameConfigs_GameConfig.GameConfig;
    readonly onClose: () => void;
}

interface UnitStatTile {
    readonly id: string;
    readonly label: string;
    readonly value: string;
    readonly extra?: string;
    readonly valueIsNumeric?: boolean;
    readonly extraIsNumeric?: boolean;
}

export function DamageChartModal({ open, gameConfig, onClose }: DamageChartModalProps) {
    const { t, languageType } = useLang();
    const { mode } = useViewportMode();
    const isPortraitMobile = mode === "mobilePortrait";
    const isShortLandscape = mode === "mobileLandscapeShort";

    const unitTypes = useMemo(() => gameConfig.getAllUnitTypeArray(), [gameConfig]);
    const [selectedUnitType, setSelectedUnitType] = useState<number>(() => unitTypes[0] ?? 0);
    const [activeTable, setActiveTable] = useState<"damage" | "moveCost">("damage");

    const resolvedUnitType = unitTypes.includes(selectedUnitType) ? selectedUnitType : (unitTypes[0] ?? 0);
    const selectedIndex = unitTypes.indexOf(resolvedUnitType);
    const hasPrev = selectedIndex > 0;
    const hasNext = (selectedIndex >= 0) && (selectedIndex < unitTypes.length - 1);
    const unitListRef = useRef<HTMLDivElement | null>(null);

    const handlePrevUnit = (): void => {
        if (hasPrev) {
            setSelectedUnitType(unitTypes[selectedIndex - 1]!);
        }
    };

    const handleNextUnit = (): void => {
        if (hasNext) {
            setSelectedUnitType(unitTypes[selectedIndex + 1]!);
        }
    };

    useModalStepperShortcuts({
        enabled: open,
        panelId: "CommonDamageChartPanel",
        canPrev: hasPrev,
        canNext: hasNext,
        onPrev: handlePrevUnit,
        onNext: handleNextUnit,
    });

    useEffect(() => {
        if ((!open) || isPortraitMobile) {
            return;
        }
        const activeEl = unitListRef.current?.querySelector<HTMLElement>(`[data-unit-type-item="${resolvedUnitType}"]`);
        activeEl?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }, [open, isPortraitMobile, resolvedUnitType]);

    const unitCfg = gameConfig.getUnitTemplateCfg(resolvedUnitType);
    const secondaryLang = Lang_Utils.getSecondaryLanguageType(languageType);

    const primaryName = Lang_Utils.getUnitName(resolvedUnitType, gameConfig, languageType) ?? Lang_Constants.UndefinedError;
    const secondaryName = Lang_Utils.getUnitName(resolvedUnitType, gameConfig, secondaryLang) ?? "";

    const statTiles = useMemo<UnitStatTile[]>(() => {
        if (unitCfg == null) {
            return [];
        }
        const tiles: UnitStatTile[] = [
            {
                id: "hp",
                label: t(Lang_TextType.TextType.Hp),
                value: `${unitCfg.getMaxHp()} / ${unitCfg.getMaxHp()}`,
            },
            {
                id: "cost",
                label: t(Lang_TextType.TextType.B0341),
                value: String(unitCfg.getProductionCost()),
            },
        ];

        let gameVersion: GameVersions_Constants.TypeName | null;
        try {
            gameVersion = Helpers_AppEnv.getGameVersion();
        } catch {
            gameVersion = null;
        }
        if (
            (gameVersion === GameVersions_Constants.TypeName.Test)
            || (gameVersion === GameVersions_Constants.TypeName.Trilogy)
        ) {
            const energy = unitCfg.getEnergyPerNormalizedHp();
            const atkRate = gameConfig.getTrilogyEnergyGainRateForAttacker();
            const defRate = gameConfig.getTrilogyEnergyGainRateForDefender();
            tiles.push({
                id: "energy",
                label: t(Lang_TextType.TextType.B1474),
                value: `${(energy * atkRate) / 100} / ${(energy * defRate) / 100}`,
            });
        }

        const fuelConsumption = unitCfg.getFuelConsumptionPerTurn();
        tiles.push({
            id: "movement",
            label: t(Lang_TextType.TextType.B0340),
            value: String(unitCfg.getMoveRange()),
            extra: Lang_Utils.getMoveTypeName(unitCfg.getMoveTypeId(), gameConfig, languageType) ?? Lang_Constants.UndefinedError,
        });
        tiles.push({
            id: "fuel",
            label: t(Lang_TextType.TextType.Fuel),
            value: `${unitCfg.getMaxFuel()} / ${unitCfg.getMaxFuel()}`,
            extra: fuelConsumption !== 0
                ? (fuelConsumption < 0 ? `+${-fuelConsumption}` : `-${fuelConsumption}`)
                : undefined,
            extraIsNumeric: true,
        });

        const minRange = unitCfg.getMinAttackRange();
        const maxRange = unitCfg.getMaxAttackRange();
        if (minRange != null) {
            tiles.push({
                id: "range",
                label: t(Lang_TextType.TextType.B0696),
                value: `${minRange} - ${maxRange ?? minRange}`,
                extra: unitCfg.getCanAttackAfterMove() ? t(Lang_TextType.TextType.B0697) : undefined,
            });
        }

        tiles.push({
            id: "vision",
            label: t(Lang_TextType.TextType.VisionRange),
            value: String(unitCfg.getVisionRange()),
        });

        const primaryAmmo = unitCfg.getPrimaryWeaponMaxAmmo();
        if (primaryAmmo != null) {
            tiles.push({
                id: "primaryAmmo",
                label: t(Lang_TextType.TextType.PrimaryWeaponAmmo),
                value: `${primaryAmmo} / ${primaryAmmo}`,
            });
        }

        const buildMat = unitCfg.getMaxBuildMaterial();
        if (buildMat != null) {
            tiles.push({
                id: "buildMaterial",
                label: t(Lang_TextType.TextType.BuildMaterial),
                value: `${buildMat} / ${buildMat}`,
            });
        }

        const produceMat = unitCfg.getMaxProduceMaterial();
        if (produceMat != null) {
            const produceUnitType = unitCfg.getProduceUnitTypeId();
            tiles.push({
                id: "produceMaterial",
                label: t(Lang_TextType.TextType.ProductionMaterial),
                value: `${produceMat} / ${produceMat}`,
                extra: produceUnitType != null
                    ? (Lang_Utils.getUnitName(produceUnitType, gameConfig, languageType) ?? Lang_Constants.UndefinedError)
                    : undefined,
            });
        }

        const flareAmmo = unitCfg.getFlareMaxAmmo();
        if (flareAmmo != null) {
            tiles.push({
                id: "flareAmmo",
                label: t(Lang_TextType.TextType.FlareAmmo),
                value: `${flareAmmo} / ${flareAmmo}`,
            });
        }

        if (unitCfg.getDiveCfg() != null) {
            tiles.push({
                id: "isDiver",
                label: t(Lang_TextType.TextType.B0371),
                value: t(Lang_TextType.TextType.Yes),
                valueIsNumeric: false,
            });
        }

        const maxLoad = unitCfg.getMaxLoadUnitsCount();
        const loadCat = unitCfg.getLoadUnitCategoryId();
        if (loadCat != null) {
            tiles.push({
                id: "loadUnit",
                label: t(Lang_TextType.TextType.B0698),
                value: maxLoad == null ? "--" : `0 / ${maxLoad}`,
                extra: maxLoad != null
                    ? (Lang_Utils.getUnitCategoryName(loadCat, gameConfig, languageType) ?? Lang_Constants.UndefinedError)
                    : undefined,
            });
        }

        return tiles;
    }, [unitCfg, gameConfig, languageType, t]);

    const damageRows = useMemo(() => {
        const atkCfg = gameConfig.getDamageChartCfgs(resolvedUnitType);
        const atkArmor = unitCfg?.getArmorTypeId();
        const rows: Array<{
            readonly key: string;
            readonly targetUnitType?: number;
            readonly targetTileType?: number;
            readonly label: string;
            readonly pAtk: string;
            readonly sAtk: string;
            readonly pDef: string;
            readonly sDef: string;
        }> = [];

        if (atkCfg == null) {
            return rows;
        }

        for (const targetUnitType of unitTypes) {
            const targetCfg = gameConfig.getUnitTemplateCfg(targetUnitType);
            const targetArmor = targetCfg?.getArmorTypeId();
            const defCfg = gameConfig.getDamageChartCfgs(targetUnitType);
            const pAtk = targetArmor != null ? atkCfg[targetArmor]?.[Units_Constants.WeaponTypeId.Primary]?.getDamage() : null;
            const sAtk = targetArmor != null ? atkCfg[targetArmor]?.[Units_Constants.WeaponTypeId.Secondary]?.getDamage() : null;
            const pDef = (defCfg != null && atkArmor != null) ? defCfg[atkArmor]?.[Units_Constants.WeaponTypeId.Primary]?.getDamage() : null;
            const sDef = (defCfg != null && atkArmor != null) ? defCfg[atkArmor]?.[Units_Constants.WeaponTypeId.Secondary]?.getDamage() : null;
            rows.push({
                key: `u-${targetUnitType}`,
                targetUnitType,
                label: Lang_Utils.getUnitName(targetUnitType, gameConfig, languageType) ?? `#${targetUnitType}`,
                pAtk: pAtk == null ? "--" : String(pAtk),
                sAtk: sAtk == null ? "--" : String(sAtk),
                pDef: pDef == null ? "--" : String(pDef),
                sDef: sDef == null ? "--" : String(sDef),
            });
        }

        for (const targetTileType of gameConfig.getTileTypeArrayForDamageChart()) {
            const targetTileCfg = gameConfig.getTileTemplateCfg(targetTileType);
            const targetArmor = targetTileCfg?.getArmorTypeId();
            const pAtk = targetArmor != null ? atkCfg[targetArmor]?.[Units_Constants.WeaponTypeId.Primary]?.getDamage() : null;
            const sAtk = targetArmor != null ? atkCfg[targetArmor]?.[Units_Constants.WeaponTypeId.Secondary]?.getDamage() : null;
            rows.push({
                key: `t-${targetTileType}`,
                targetTileType,
                label: Lang_Utils.getTileName(targetTileType, gameConfig, languageType) ?? `#${targetTileType}`,
                pAtk: pAtk == null ? "--" : String(pAtk),
                sAtk: sAtk == null ? "--" : String(sAtk),
                pDef: "--",
                sDef: "--",
            });
        }

        return rows;
    }, [gameConfig, resolvedUnitType, unitCfg, unitTypes, languageType]);

    const moveCostRows = useMemo(() => {
        const moveTypeId = unitCfg?.getMoveTypeId();
        if (moveTypeId == null) {
            return [];
        }
        return gameConfig.getTileTypeArrayForTileChart().map(tileType => {
            const moveCostCfg = gameConfig.getMoveCostCfg(tileType);
            const cost = moveCostCfg?.[moveTypeId]?.getCost();
            return {
                tileType,
                label: Lang_Utils.getTileName(tileType, gameConfig, languageType) ?? `#${tileType}`,
                costText: cost == null ? "--" : String(cost),
            };
        });
    }, [gameConfig, unitCfg, languageType]);

    const handleSwitchToTileChart = (): void => {
        onClose();
        void openPanelOrLegacy("CommonTileChartPanel", { gameConfig });
    };

    const unitOptions = useMemo<readonly SelectOption<number>[]>(() => {
        if (!isPortraitMobile) {
            return [];
        }
        return unitTypes.map(unitType => {
            const name = Lang_Utils.getUnitName(unitType, gameConfig, languageType) ?? `#${unitType}`;
            return {
                value: unitType,
                textValue: `${name} #${unitType}`,
                label: (
                    <span
                        data-unit-type-option={unitType}
                        className="flex min-w-0 items-center gap-2"
                    >
                        <UnitSprite
                            unitTypeId={unitType}
                            playerIndex={Players_Constants.PlayerIndex.First}
                            size={24}
                        />
                        <span className="min-w-0 flex-1 whitespace-normal break-words font-medium text-text-primary">
                            {name}
                        </span>
                        <span className="tw-tabular shrink-0 font-mono text-[11px] text-text-muted group-data-[selected]/select-item:text-accent-gold">
                            {`#${unitType}`}
                        </span>
                    </span>
                ),
            };
        });
    }, [isPortraitMobile, unitTypes, gameConfig, languageType]);

    const unitListNode = (
        <div
            ref={unitListRef}
            data-damage-chart-unit-list="true"
            className="flex w-44 shrink-0 flex-col gap-1 overflow-y-auto border-r border-border-subtle pr-2 lg:w-52"
        >
            {unitTypes.map(unitType => {
                const active = unitType === resolvedUnitType;
                const name = Lang_Utils.getUnitName(unitType, gameConfig, languageType) ?? `#${unitType}`;
                return (
                    <button
                        key={unitType}
                        type="button"
                        aria-pressed={active}
                        data-unit-type-item={unitType}
                        onClick={() => setSelectedUnitType(unitType)}
                        className={cn(
                            "flex w-full shrink-0 cursor-pointer items-center gap-2 rounded-control border px-2 py-1.5 text-left",
                            "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                            active
                                ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-strong hover:text-text-primary",
                        )}
                    >
                        <UnitSprite
                            unitTypeId={unitType}
                            playerIndex={Players_Constants.PlayerIndex.First}
                            size={24}
                        />
                        <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium text-text-primary">{name}</div>
                            <div className="tw-tabular font-mono text-[11px] text-text-muted">{`#${unitType}`}</div>
                        </div>
                    </button>
                );
            })}
        </div>
    );

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="CommonDamageChartPanel"
            scope="route"
            layer={15}
            containerClassName="z-[32]"
            size="xl"
            mobileVariant="fullscreen"
            title={t(Lang_TextType.TextType.Units)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            headerActions={(
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-chart-switch-btn="tile"
                    leftIcon={<ArrowLeftRight className="size-3.5" aria-hidden="true" />}
                    onClick={handleSwitchToTileChart}
                    className={getOverlayHeaderActionButtonClassName(isShortLandscape)}
                >
                    {t(Lang_TextType.TextType.B0899)}
                </Button>
            )}
            className={!isPortraitMobile && !isShortLandscape ? "h-[min(44rem,86dvh)]" : undefined}
            bodyClassName={cn(
                "flex min-h-0 flex-1 gap-2.5 overflow-hidden",
                isPortraitMobile ? "flex-col" : "flex-row",
            )}
            footer={(
                <>
                    <ModalItemStepper
                        currentIndex={selectedIndex}
                        totalCount={unitTypes.length}
                        onPrev={handlePrevUnit}
                        onNext={handleNextUnit}
                    />
                    <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                </>
            )}
        >
            {isPortraitMobile ? (
                <div data-damage-chart-unit-select="true" className="shrink-0">
                    <Select<number>
                        value={resolvedUnitType}
                        onValueChange={nextUnitType => setSelectedUnitType(nextUnitType)}
                        options={unitOptions}
                        disabled={unitTypes.length === 0}
                        aria-label={t(Lang_TextType.TextType.Units)}
                        panelId="CommonDamageChartUnitSelect"
                        backdropVariant="scrim"
                        className="rounded-panel bg-surface-1 p-2.5 hover:bg-surface-1/90 data-[popup-open]:border-accent-gold-border"
                        popupClassName="w-[var(--anchor-width)]"
                        listClassName="max-h-[min(60dvh,var(--available-height,60dvh))]"
                        renderValue={() => (
                            <span className="flex min-w-0 items-center gap-3">
                                <span className="flex size-12 shrink-0 items-center justify-center rounded-control border border-border-subtle bg-surface-0">
                                    <UnitSprite
                                        unitTypeId={resolvedUnitType}
                                        size={32}
                                    />
                                </span>
                                <span className="flex min-w-0 flex-1 flex-col">
                                    <span className="truncate text-base font-semibold leading-snug text-text-primary">
                                        {primaryName}
                                    </span>
                                    {secondaryName && secondaryName !== primaryName && (
                                        <span className="truncate text-xs text-text-secondary">
                                            {secondaryName}
                                        </span>
                                    )}
                                </span>
                            </span>
                        )}
                    />
                </div>
            ) : unitListNode}

            <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5">
                {!isPortraitMobile && (
                    <div className="flex shrink-0 items-center gap-3 rounded-panel border border-border-default bg-surface-1 p-2.5">
                        <div className="flex size-12 shrink-0 items-center justify-center rounded-control border border-border-subtle bg-surface-0">
                            <UnitSprite unitTypeId={resolvedUnitType} size={32} />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-base font-semibold leading-snug text-text-primary">
                                {primaryName}
                            </h3>
                            {secondaryName && secondaryName !== primaryName && (
                                <p className="text-xs text-text-secondary">{secondaryName}</p>
                            )}
                        </div>
                    </div>
                )}

                <div className="grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
                    {statTiles.map(tile => (
                        <ChartStatCard
                            key={tile.id}
                            dataUnitStat={tile.id}
                            label={tile.label}
                            value={tile.value}
                            extra={tile.extra}
                            valueIsNumeric={tile.valueIsNumeric}
                            extraIsNumeric={tile.extraIsNumeric}
                        />
                    ))}
                </div>

                <div role="tablist" className="flex shrink-0 items-center gap-1.5 border-b border-border-subtle pb-1.5">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTable === "damage"}
                        data-damage-chart-tab="damage"
                        onClick={() => setActiveTable("damage")}
                        className={cn(
                            "inline-flex min-h-[var(--tw-control-height-sm)] cursor-pointer items-center rounded-control border px-3 py-1 text-xs font-medium",
                            activeTable === "damage"
                                ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-default hover:text-text-primary",
                        )}
                    >
                        {t(Lang_TextType.TextType.B0334)}
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTable === "moveCost"}
                        data-damage-chart-tab="moveCost"
                        onClick={() => setActiveTable("moveCost")}
                        className={cn(
                            "inline-flex min-h-[var(--tw-control-height-sm)] cursor-pointer items-center rounded-control border px-3 py-1 text-xs font-medium",
                            activeTable === "moveCost"
                                ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-default hover:text-text-primary",
                        )}
                    >
                        {t(Lang_TextType.TextType.B0351)}
                    </button>
                </div>

                {activeTable === "damage" ? (
                    <div data-damage-table="true" className="shrink-0 overflow-x-auto rounded-panel border border-border-subtle bg-surface-1">
                        <table className="w-full border-collapse text-xs">
                            <thead className="bg-surface-2 text-text-secondary">
                                <tr className="border-b border-border-subtle">
                                    <th className="px-2 py-1.5 text-left font-medium" rowSpan={2}>#</th>
                                    <th className="px-2 py-1.5 text-center font-medium" colSpan={2}>{t(Lang_TextType.TextType.B0694)}</th>
                                    <th className="px-2 py-1.5 text-center font-medium" colSpan={2}>{t(Lang_TextType.TextType.B0695)}</th>
                                </tr>
                                <tr className="border-b border-border-subtle text-[11px]">
                                    <th className="px-2 py-1 text-right font-medium">{t(Lang_TextType.TextType.B0692)}</th>
                                    <th className="px-2 py-1 text-right font-medium">{t(Lang_TextType.TextType.B0693)}</th>
                                    <th className="px-2 py-1 text-right font-medium">{t(Lang_TextType.TextType.B0692)}</th>
                                    <th className="px-2 py-1 text-right font-medium">{t(Lang_TextType.TextType.B0693)}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border-subtle">
                                {damageRows.map((row, idx) => (
                                    <tr key={row.key} className={idx % 2 === 0 ? "bg-surface-1" : "bg-surface-2/40"}>
                                        <td className="px-2 py-1">
                                            <div className="flex items-center gap-2">
                                                {row.targetUnitType != null ? (
                                                    <UnitSprite unitTypeId={row.targetUnitType} size={20} />
                                                ) : row.targetTileType != null ? (
                                                    <TileSprite gameConfig={gameConfig} tileType={row.targetTileType} size={20} />
                                                ) : null}
                                                <span className="truncate font-medium text-text-primary">{row.label}</span>
                                            </div>
                                        </td>
                                        <td className="tw-tabular px-2 py-1 text-right font-mono text-text-primary">{row.pAtk}</td>
                                        <td className="tw-tabular px-2 py-1 text-right font-mono text-text-secondary">{row.sAtk}</td>
                                        <td className="tw-tabular px-2 py-1 text-right font-mono text-text-primary">{row.pDef}</td>
                                        <td className="tw-tabular px-2 py-1 text-right font-mono text-text-secondary">{row.sDef}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div data-move-cost-table="true" className="grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
                        {moveCostRows.map(row => (
                            <div
                                key={row.tileType}
                                className="flex items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-2 py-1"
                            >
                                <div className="flex min-w-0 items-center gap-1.5">
                                    <TileSprite gameConfig={gameConfig} tileType={row.tileType} size={20} />
                                    <span className="truncate text-xs text-text-primary">{row.label}</span>
                                </div>
                                <span className="tw-tabular shrink-0 font-mono text-xs font-semibold text-accent-gold">
                                    {row.costText}
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </AdaptiveOverlay>
    );
}
