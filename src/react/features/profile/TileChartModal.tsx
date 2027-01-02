import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import {
    type GameConfigs_GameConfig,
    Helpers_Text,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Tiles_Constants_DefaultCustomTileData,
    Tiles_Constants_MapWeapon,
    UiBridges_AppUiBridge,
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

export interface TileChartModalProps {
    readonly open: boolean;
    readonly gameConfig: GameConfigs_GameConfig.GameConfig;
    readonly onClose: () => void;
}

interface TileStatItem {
    readonly id: string;
    readonly label: string;
    readonly value: string;
    readonly extra?: string;
    readonly valueIsNumeric?: boolean;
    readonly extraIsNumeric?: boolean;
    readonly helpContent?: () => string;
}

export function TileChartModal({ open, gameConfig, onClose }: TileChartModalProps) {
    const { t, languageType } = useLang();
    const { mode } = useViewportMode();
    const isPortraitMobile = mode === "mobilePortrait";
    const isShortLandscape = mode === "mobileLandscapeShort";

    const tileTypes = useMemo(() => gameConfig.getTileTypeArrayForTileChart(), [gameConfig]);
    const [selectedTileType, setSelectedTileType] = useState<number>(() => tileTypes[0] ?? 0);

    const resolvedTileType = tileTypes.includes(selectedTileType) ? selectedTileType : (tileTypes[0] ?? 0);
    const selectedIndex = tileTypes.indexOf(resolvedTileType);
    const hasPrev = selectedIndex > 0;
    const hasNext = (selectedIndex >= 0) && (selectedIndex < tileTypes.length - 1);
    const tileListRef = useRef<HTMLDivElement | null>(null);

    const handlePrevTile = (): void => {
        if (hasPrev) {
            setSelectedTileType(tileTypes[selectedIndex - 1]!);
        }
    };

    const handleNextTile = (): void => {
        if (hasNext) {
            setSelectedTileType(tileTypes[selectedIndex + 1]!);
        }
    };

    useModalStepperShortcuts({
        enabled: open,
        panelId: "CommonTileChartPanel",
        canPrev: hasPrev,
        canNext: hasNext,
        onPrev: handlePrevTile,
        onNext: handleNextTile,
    });

    useEffect(() => {
        if ((!open) || isPortraitMobile) {
            return;
        }
        const activeEl = tileListRef.current?.querySelector<HTMLElement>(`[data-tile-type-item="${resolvedTileType}"]`);
        activeEl?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }, [open, isPortraitMobile, resolvedTileType]);

    const tileCfg = gameConfig.getTileTemplateCfg(resolvedTileType);
    const secondaryLang = Lang_Utils.getSecondaryLanguageType(languageType);

    const primaryName = Lang_Utils.getTileName(resolvedTileType, gameConfig, languageType) ?? Lang_Constants.UndefinedError;
    const secondaryName = Lang_Utils.getTileName(resolvedTileType, gameConfig, secondaryLang) ?? "";

    const statItems = useMemo<TileStatItem[]>(() => {
        if (tileCfg == null) {
            return [];
        }
        const items: TileStatItem[] = [];
        const add = (item: TileStatItem): void => {
            items.push(item);
        };

        if (tileCfg.getDefenseUnitCategoryId() !== Units_Constants.CategoryId.None) {
            add({
                id: "defenseBonus",
                label: t(Lang_TextType.TextType.B0352),
                value: Helpers_Text.getSignedNumText(tileCfg.getDefenseAmount()),
                extra: Lang_Utils.getUnitCategoryName(tileCfg.getDefenseUnitCategoryId(), gameConfig, languageType) ?? Lang_Constants.UndefinedError,
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0088),
            });
        }

        if (tileCfg.getIncomePerTurn() !== 0) {
            add({
                id: "income",
                label: t(Lang_TextType.TextType.Income),
                value: String(tileCfg.getIncomePerTurn()),
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0086),
            });
        }

        if (
            tileCfg.getVisionRange()
            || tileCfg.getIsVisionEnabledForAllPlayers()
            || (tileCfg.getMaxCapturePoint() != null)
        ) {
            add({
                id: "vision",
                label: t(Lang_TextType.TextType.VisionRange),
                value: String(tileCfg.getVisionRange()),
                extra: tileCfg.getIsVisionEnabledForAllPlayers() ? t(Lang_TextType.TextType.B1130) : undefined,
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0082),
            });
        }

        const hideCat = tileCfg.getHideUnitCategoryId();
        if (hideCat != null) {
            add({
                id: "hideUnitCategory",
                label: t(Lang_TextType.TextType.HidableUnits),
                value: Lang_Utils.getUnitCategoryName(hideCat, gameConfig, languageType) ?? Lang_Constants.UndefinedError,
                valueIsNumeric: false,
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0079),
            });
        }

        if (tileCfg.getIsDefeatedOnCapture()) {
            add({
                id: "isDefeatOnCapture",
                label: t(Lang_TextType.TextType.DefeatIfCaptured),
                value: t(Lang_TextType.TextType.Yes),
                valueIsNumeric: false,
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0077),
            });
        }

        const produceCat = tileCfg.getProduceUnitCategoryId();
        if (produceCat) {
            add({
                id: "produceUnitCategory",
                label: t(Lang_TextType.TextType.ProducibleUnits),
                value: Lang_Utils.getUnitCategoryName(produceCat, gameConfig, languageType) ?? Lang_Constants.UndefinedError,
                valueIsNumeric: false,
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0074),
            });
        }

        if (tileCfg.getGlobalAttackBonus() || tileCfg.getGlobalDefenseBonus()) {
            add({
                id: "globalBonus",
                label: t(Lang_TextType.TextType.B0359),
                value: `${tileCfg.getGlobalAttackBonus()} / ${tileCfg.getGlobalDefenseBonus()}`,
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0068),
            });
        }

        const repairCat = tileCfg.getRepairUnitCategoryId();
        if ((repairCat != null) && (repairCat !== Units_Constants.CategoryId.None)) {
            const repairAmt = tileCfg.getRepairAmount();
            add({
                id: "repairUnitCategory",
                label: t(Lang_TextType.TextType.RepairableUnits),
                value: Lang_Utils.getUnitCategoryName(repairCat, gameConfig, languageType) ?? Lang_Constants.UndefinedError,
                extra: repairAmt == null ? t(Lang_TextType.TextType.B0044) : Helpers_Text.getSignedNumText(repairAmt * 10),
                valueIsNumeric: false,
                extraIsNumeric: repairAmt != null,
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0065),
            });
        }

        const blockCat = tileCfg.getBlockEnemyUnitCategoryId();
        if (blockCat != null) {
            add({
                id: "blockEnemyUnit",
                label: t(Lang_TextType.TextType.BlockableEnemyUnits),
                value: Lang_Utils.getUnitCategoryName(blockCat, gameConfig, languageType) ?? Lang_Constants.UndefinedError,
                valueIsNumeric: false,
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0012),
            });
        }

        const coBoardCat = tileCfg.getCoBoardUnitCategoryId();
        if (coBoardCat != null) {
            add({
                id: "coBoardUnit",
                label: t(Lang_TextType.TextType.CoBoardableUnit),
                value: Lang_Utils.getUnitCategoryName(coBoardCat, gameConfig, languageType) ?? Lang_Constants.UndefinedError,
                valueIsNumeric: false,
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0011),
            });
        }

        const maxHp = tileCfg.getMaxHp();
        if (maxHp != null) {
            add({
                id: "hp",
                label: t(Lang_TextType.TextType.Hp),
                value: `${maxHp} / ${maxHp}`,
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0059),
            });
        }

        const maxCapture = tileCfg.getMaxCapturePoint();
        if (maxCapture != null) {
            add({
                id: "capturePoint",
                label: t(Lang_TextType.TextType.CapturePoint),
                value: `${maxCapture} / ${maxCapture}`,
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0052),
            });
        }

        const maxBuild = tileCfg.getMaxBuildPoint();
        if (maxBuild != null) {
            add({
                id: "buildPoint",
                label: t(Lang_TextType.TextType.BuildPoint),
                value: `${maxBuild} / ${maxBuild}`,
                helpContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0051),
            });
        }

        const mwType = tileCfg.getMapWeaponTypeId();
        if ((mwType === Tiles_Constants_MapWeapon.TypeId.Crystal) || (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCrystal)) {
            const c = Tiles_Constants_DefaultCustomTileData.Crystal;
            add({ id: "crystalRadius", label: t(Lang_TextType.TextType.EffectiveRadius), value: String(c.getRadius()) });
            if (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCrystal) {
                add({ id: "crystalPriority", label: t(Lang_TextType.TextType.Priority), value: String(c.getPriority()) });
                add({ id: "crystalSelf", label: t(Lang_TextType.TextType.AffectOwner), value: c.getCanAffectSelf() ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No), valueIsNumeric: false });
                add({ id: "crystalAlly", label: t(Lang_TextType.TextType.AffectAlly), value: c.getCanAffectAlly() ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No), valueIsNumeric: false });
                add({ id: "crystalEnemy", label: t(Lang_TextType.TextType.AffectEnemy), value: c.getCanAffectEnemy() ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No), valueIsNumeric: false });
                add({ id: "crystalFund", label: t(Lang_TextType.TextType.FundOffset), value: String(c.getOffsetFund()) });
                add({ id: "crystalEnergy", label: t(Lang_TextType.TextType.CoEnergyOffset$), value: String(c.getOffsetEnergyPercentage()) });
            }
            add({
                id: "crystalHp",
                label: t(Lang_TextType.TextType.UnitsHpOffset),
                value: String(c.getOffsetHp()),
                extra: c.getCanBeFatal() ? t(Lang_TextType.TextType.CanBeFatal) : undefined,
            });
            if (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCrystal) {
                add({ id: "crystalFuel", label: t(Lang_TextType.TextType.UnitsFuelOffset$), value: String(c.getOffsetFuelPercentage()) });
                add({ id: "crystalAmmo", label: t(Lang_TextType.TextType.UnitsPriAmmoOffset$), value: String(c.getOffsetPrimaryAmmoPercentage()) });
            }
        }

        const isAnyCannon = (mwType === Tiles_Constants_MapWeapon.TypeId.CannonUp)
            || (mwType === Tiles_Constants_MapWeapon.TypeId.CannonRight)
            || (mwType === Tiles_Constants_MapWeapon.TypeId.CannonDown)
            || (mwType === Tiles_Constants_MapWeapon.TypeId.CannonLeft)
            || (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon);
        if (isAnyCannon) {
            const cc = Tiles_Constants_DefaultCustomTileData.CustomCannon;
            if ((mwType === Tiles_Constants_MapWeapon.TypeId.CannonUp) || (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon)) {
                add({ id: "cannonUp", label: t(Lang_TextType.TextType.RangeUp), value: String(Tiles_Constants_DefaultCustomTileData.CannonUp.getRangeForUp()) });
            }
            if ((mwType === Tiles_Constants_MapWeapon.TypeId.CannonRight) || (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon)) {
                add({ id: "cannonRight", label: t(Lang_TextType.TextType.RangeRight), value: String(Tiles_Constants_DefaultCustomTileData.CannonRight.getRangeForRight()) });
            }
            if ((mwType === Tiles_Constants_MapWeapon.TypeId.CannonDown) || (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon)) {
                add({ id: "cannonDown", label: t(Lang_TextType.TextType.RangeDown), value: String(Tiles_Constants_DefaultCustomTileData.CannonDown.getRangeForDown()) });
            }
            if ((mwType === Tiles_Constants_MapWeapon.TypeId.CannonLeft) || (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon)) {
                add({ id: "cannonLeft", label: t(Lang_TextType.TextType.RangeLeft), value: String(Tiles_Constants_DefaultCustomTileData.CannonLeft.getRangeForLeft()) });
            }
            if (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon) {
                add({ id: "cannonPriority", label: t(Lang_TextType.TextType.Priority), value: String(cc.getPriority()) });
                add({ id: "cannonMaxTarget", label: t(Lang_TextType.TextType.MaxTargets), value: String(cc.getMaxTargetCount()) });
                add({ id: "cannonSelf", label: t(Lang_TextType.TextType.AffectOwner), value: cc.getCanAffectSelf() ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No), valueIsNumeric: false });
                add({ id: "cannonAlly", label: t(Lang_TextType.TextType.AffectAlly), value: cc.getCanAffectAlly() ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No), valueIsNumeric: false });
                add({ id: "cannonEnemy", label: t(Lang_TextType.TextType.AffectEnemy), value: cc.getCanAffectEnemy() ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No), valueIsNumeric: false });
            }
            add({
                id: "cannonHp",
                label: t(Lang_TextType.TextType.UnitsHpOffset),
                value: String(cc.getOffsetHp()),
                extra: cc.getCanBeFatal() ? t(Lang_TextType.TextType.CanBeFatal) : undefined,
            });
            if (mwType === Tiles_Constants_MapWeapon.TypeId.CustomCannon) {
                add({ id: "cannonFuel", label: t(Lang_TextType.TextType.UnitsFuelOffset$), value: String(cc.getOffsetFuelPercentage()) });
                add({ id: "cannonAmmo", label: t(Lang_TextType.TextType.UnitsPriAmmoOffset$), value: String(cc.getOffsetPrimaryAmmoPercentage()) });
            }
        }

        if ((mwType === Tiles_Constants_MapWeapon.TypeId.LaserTurret) || (mwType === Tiles_Constants_MapWeapon.TypeId.CustomLaserTurret)) {
            const lt = Tiles_Constants_DefaultCustomTileData.CustomLaserTurret;
            add({ id: "laserUp", label: t(Lang_TextType.TextType.RangeUp), value: String(lt.getRangeForUp()) });
            add({ id: "laserRight", label: t(Lang_TextType.TextType.RangeRight), value: String(lt.getRangeForRight()) });
            add({ id: "laserDown", label: t(Lang_TextType.TextType.RangeDown), value: String(lt.getRangeForDown()) });
            add({ id: "laserLeft", label: t(Lang_TextType.TextType.RangeLeft), value: String(lt.getRangeForLeft()) });
            if (mwType === Tiles_Constants_MapWeapon.TypeId.CustomLaserTurret) {
                add({ id: "laserPriority", label: t(Lang_TextType.TextType.Priority), value: String(lt.getPriority()) });
                add({ id: "laserSelf", label: t(Lang_TextType.TextType.AffectOwner), value: lt.getCanAffectSelf() ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No), valueIsNumeric: false });
                add({ id: "laserAlly", label: t(Lang_TextType.TextType.AffectAlly), value: lt.getCanAffectAlly() ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No), valueIsNumeric: false });
                add({ id: "laserEnemy", label: t(Lang_TextType.TextType.AffectEnemy), value: lt.getCanAffectEnemy() ? t(Lang_TextType.TextType.Yes) : t(Lang_TextType.TextType.No), valueIsNumeric: false });
            }
            add({
                id: "laserHp",
                label: t(Lang_TextType.TextType.UnitsHpOffset),
                value: String(lt.getOffsetHp()),
                extra: lt.getCanBeFatal() ? t(Lang_TextType.TextType.CanBeFatal) : undefined,
            });
            if (mwType === Tiles_Constants_MapWeapon.TypeId.CustomLaserTurret) {
                add({ id: "laserFuel", label: t(Lang_TextType.TextType.UnitsFuelOffset$), value: String(lt.getOffsetFuelPercentage()) });
                add({ id: "laserAmmo", label: t(Lang_TextType.TextType.UnitsPriAmmoOffset$), value: String(lt.getOffsetPrimaryAmmoPercentage()) });
            }
        }

        return items;
    }, [tileCfg, gameConfig, languageType, t]);

    const hasHp = Boolean(tileCfg?.getMaxHp());

    const moveCostRows = useMemo(() => {
        if (hasHp || (tileCfg == null)) {
            return [];
        }
        const moveCostCfg = gameConfig.getMoveCostCfg(tileCfg.getTileTypeId());
        return gameConfig.getAllUnitTypeArray().map(unitType => {
            const moveTypeId = gameConfig.getUnitTemplateCfg(unitType)?.getMoveTypeId();
            const cost = (moveCostCfg != null && moveTypeId != null) ? moveCostCfg[moveTypeId]?.getCost() : null;
            return {
                unitType,
                label: Lang_Utils.getUnitName(unitType, gameConfig, languageType) ?? `#${unitType}`,
                costText: cost == null ? "--" : String(cost),
            };
        });
    }, [hasHp, tileCfg, gameConfig, languageType]);

    const defenseDamageRows = useMemo(() => {
        if (!hasHp || (tileCfg == null)) {
            return [];
        }
        const targetArmor = tileCfg.getArmorTypeId();
        return gameConfig.getAllUnitTypeArray().map(attackerUnitType => {
            const atkCfg = gameConfig.getDamageChartCfgs(attackerUnitType);
            const pDmg = targetArmor != null ? atkCfg?.[targetArmor]?.[Units_Constants.WeaponTypeId.Primary]?.getDamage() : null;
            const sDmg = targetArmor != null ? atkCfg?.[targetArmor]?.[Units_Constants.WeaponTypeId.Secondary]?.getDamage() : null;
            return {
                attackerUnitType,
                label: Lang_Utils.getUnitName(attackerUnitType, gameConfig, languageType) ?? `#${attackerUnitType}`,
                pDmg: pDmg == null ? "--" : String(pDmg),
                sDmg: sDmg == null ? "--" : String(sDmg),
            };
        });
    }, [hasHp, tileCfg, gameConfig, languageType]);

    const handleSwitchToDamageChart = (): void => {
        onClose();
        void openPanelOrLegacy("CommonDamageChartPanel", { gameConfig });
    };

    const tileOptions = useMemo<readonly SelectOption<number>[]>(() => {
        if (!isPortraitMobile) {
            return [];
        }
        return tileTypes.map(tileType => {
            const name = Lang_Utils.getTileName(tileType, gameConfig, languageType) ?? `#${tileType}`;
            return {
                value: tileType,
                textValue: `${name} #${tileType}`,
                label: (
                    <span
                        data-tile-type-option={tileType}
                        className="flex min-w-0 items-center gap-2"
                    >
                        <TileSprite gameConfig={gameConfig} tileType={tileType} size={24} />
                        <span className="min-w-0 flex-1 whitespace-normal break-words font-medium text-text-primary">
                            {name}
                        </span>
                        <span className="tw-tabular shrink-0 font-mono text-[11px] text-text-muted group-data-[selected]/select-item:text-accent-gold">
                            {`#${tileType}`}
                        </span>
                    </span>
                ),
            };
        });
    }, [isPortraitMobile, tileTypes, gameConfig, languageType]);

    const tileListNode = (
        <div
            ref={tileListRef}
            data-tile-chart-list="true"
            className="flex w-44 shrink-0 flex-col gap-1 overflow-y-auto border-r border-border-subtle pr-2 lg:w-52"
        >
            {tileTypes.map(tileType => {
                const active = tileType === resolvedTileType;
                const name = Lang_Utils.getTileName(tileType, gameConfig, languageType) ?? `#${tileType}`;
                return (
                    <button
                        key={tileType}
                        type="button"
                        aria-pressed={active}
                        data-tile-type-item={tileType}
                        onClick={() => setSelectedTileType(tileType)}
                        className={cn(
                            "flex w-full shrink-0 cursor-pointer items-center gap-2 rounded-control border px-2 py-1 text-left",
                            "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                            active
                                ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-strong hover:text-text-primary",
                        )}
                    >
                        <TileSprite gameConfig={gameConfig} tileType={tileType} size={24} />
                        <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium text-text-primary">{name}</div>
                            <div className="tw-tabular font-mono text-[11px] text-text-muted">{`#${tileType}`}</div>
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
            panelId="CommonTileChartPanel"
            scope="route"
            layer={15}
            containerClassName="z-[32]"
            size="xl"
            mobileVariant="fullscreen"
            title={t(Lang_TextType.TextType.B0899)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            headerActions={(
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-chart-switch-btn="unit"
                    leftIcon={<ArrowLeftRight className="size-3.5" aria-hidden="true" />}
                    onClick={handleSwitchToDamageChart}
                    className={getOverlayHeaderActionButtonClassName(isShortLandscape)}
                >
                    {t(Lang_TextType.TextType.Units)}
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
                        totalCount={tileTypes.length}
                        onPrev={handlePrevTile}
                        onNext={handleNextTile}
                    />
                    <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                        {t(Lang_TextType.TextType.B0204)}
                    </Button>
                </>
            )}
        >
            {isPortraitMobile ? (
                <div data-tile-chart-select="true" className="shrink-0">
                    <Select<number>
                        value={resolvedTileType}
                        onValueChange={nextTileType => setSelectedTileType(nextTileType)}
                        options={tileOptions}
                        disabled={tileTypes.length === 0}
                        aria-label={t(Lang_TextType.TextType.B0899)}
                        panelId="CommonTileChartTileSelect"
                        backdropVariant="scrim"
                        className="rounded-panel bg-surface-1 p-2.5 hover:bg-surface-1/90 data-[popup-open]:border-accent-gold-border"
                        valueClassName="overflow-visible"
                        popupClassName="w-[var(--anchor-width)]"
                        listClassName="max-h-[min(60dvh,var(--available-height,60dvh))]"
                        renderValue={() => (
                            <span className="flex min-w-0 items-center gap-3">
                                <span className="flex size-12 shrink-0 items-center justify-center overflow-visible rounded-control border border-border-subtle bg-surface-0">
                                    <TileSprite gameConfig={gameConfig} tileType={resolvedTileType} size={32} />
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
            ) : tileListNode}

            <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5">
                {!isPortraitMobile && (
                    <div className="flex shrink-0 items-center gap-3 rounded-panel border border-border-default bg-surface-1 p-2.5">
                        <div className="flex size-12 shrink-0 items-center justify-center overflow-visible rounded-control border border-border-subtle bg-surface-0">
                            <TileSprite gameConfig={gameConfig} tileType={resolvedTileType} size={32} />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-base font-semibold leading-snug text-text-primary">{primaryName}</h3>
                            {secondaryName && secondaryName !== primaryName && (
                                <p className="text-xs text-text-secondary">{secondaryName}</p>
                            )}
                        </div>
                    </div>
                )}

                {statItems.length > 0 && (
                    <div className="grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {statItems.map(item => (
                            <ChartStatCard
                                key={item.id}
                                dataTileStat={item.id}
                                label={item.label}
                                value={item.value}
                                extra={item.extra}
                                valueIsNumeric={item.valueIsNumeric}
                                extraIsNumeric={item.extraIsNumeric}
                                helpButtonLabel={`${t(Lang_TextType.TextType.B0143)} ${item.label}`}
                                onHelp={item.helpContent != null
                                    ? () => {
                                        UiBridges_AppUiBridge.showHelp({
                                            getTitle: () => item.label,
                                            getContent: item.helpContent!,
                                        });
                                    }
                                    : undefined}
                            />
                        ))}
                    </div>
                )}

                {!hasHp ? (
                    <section data-tile-move-cost="true" className="flex flex-col gap-1.5">
                        <h4 className="text-xs font-semibold text-text-secondary">
                            {t(Lang_TextType.TextType.B0351)}
                        </h4>
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
                            {moveCostRows.map(row => (
                                <div
                                    key={row.unitType}
                                    className="flex items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-2 py-1"
                                >
                                    <div className="flex min-w-0 items-center gap-1.5">
                                        <UnitSprite unitTypeId={row.unitType} size={20} />
                                        <span className="truncate text-xs text-text-primary">{row.label}</span>
                                    </div>
                                    <span className="tw-tabular shrink-0 font-mono text-xs font-semibold text-accent-gold">
                                        {row.costText}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </section>
                ) : (
                    <section data-tile-defense-damage="true" className="flex flex-col gap-1.5">
                        <h4 className="text-xs font-semibold text-text-secondary">
                            {t(Lang_TextType.TextType.B0695)}
                        </h4>
                        <div className="overflow-x-auto rounded-panel border border-border-subtle bg-surface-1">
                            <table className="w-full border-collapse text-xs">
                                <thead className="bg-surface-2 text-text-secondary">
                                    <tr className="border-b border-border-subtle">
                                        <th className="px-2 py-1.5 text-left font-medium">#</th>
                                        <th className="px-2 py-1.5 text-right font-medium">{t(Lang_TextType.TextType.B0692)}</th>
                                        <th className="px-2 py-1.5 text-right font-medium">{t(Lang_TextType.TextType.B0693)}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border-subtle">
                                    {defenseDamageRows.map((row, idx) => (
                                        <tr key={row.attackerUnitType} className={idx % 2 === 0 ? "bg-surface-1" : "bg-surface-2/40"}>
                                            <td className="px-2 py-1">
                                                <div className="flex items-center gap-2">
                                                    <UnitSprite unitTypeId={row.attackerUnitType} size={20} />
                                                    <span className="truncate font-medium text-text-primary">{row.label}</span>
                                                </div>
                                            </td>
                                            <td className="tw-tabular px-2 py-1 text-right font-mono text-text-primary">{row.pDmg}</td>
                                            <td className="tw-tabular px-2 py-1 text-right font-mono text-text-secondary">{row.sDmg}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}
            </div>
        </AdaptiveOverlay>
    );
}
