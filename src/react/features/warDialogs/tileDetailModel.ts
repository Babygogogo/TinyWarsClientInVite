import {
    Helpers_Misc,
    Helpers_Text,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Tiles_Constants_Common,
    Tiles_Constants_CustomLimits,
    Tiles_Constants_MapWeapon,
    UiBridges_AppUiBridge,
    Units_Constants,
    WarTypes_Utils,
    type BaseWar_Model_War,
    type Tiles_Tile,
} from "../../../internal.ts";
import { TileCustomBuildingData } from "../../../proto/schema/CommonProto/WarSerialization/TileCustomBuildingData.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";

export interface TileInfoRowSpec {
    readonly infoType: Tiles_Constants_Common.InfoTypeId;
    readonly title: string;
    readonly value: string;
    readonly extra?: string;
    readonly helpContent?: string;
    readonly canModify: boolean;
    readonly unitTypeList?: readonly number[];
    readonly isBuffRow?: boolean;
}

export interface TileMoveCostRowSpec {
    readonly unitType: number;
    readonly cost: number | null;
}

export interface TileDamageRowSpec {
    readonly unitType: number;
    readonly primaryDamage: number | null;
    readonly secondaryDamage: number | null;
}

export function buildTileInfoRows(war: BaseWar_Model_War.War, tile: Tiles_Tile.Tile): TileInfoRowSpec[] {
    const canCheat = WarTypes_Utils.checkCanCheatInWar(war.getWarType());
    const gcData = tile.getGameConfig();
    const templateCfg = tile.getTemplateCfg();
    const isCustomBuilding = tile.getIsCustomizableBuilding();
    const mapWeaponType = templateCfg.getMapWeaponTypeId();
    const isCustomCrystal = mapWeaponType === Tiles_Constants_MapWeapon.TypeId.CustomCrystal;
    const isCustomCannon = mapWeaponType === Tiles_Constants_MapWeapon.TypeId.CustomCannon;
    const isCustomLaser = mapWeaponType === Tiles_Constants_MapWeapon.TypeId.CustomLaserTurret;
    const isCustomWeapon = tile.checkIsCustomMapWeapon();

    const rows: TileInfoRowSpec[] = [];

    if ((templateCfg.getDefenseUnitCategoryId() !== Units_Constants.CategoryId.None) || isCustomBuilding) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.DefenseBonus,
            title: Lang_Utils.getText(Lang_TextType.TextType.B0352),
            value: isCustomBuilding
                ? String(tile.getDefenseUnitTypeArray()?.length ?? 0)
                : (Lang_Utils.getUnitCategoryName(templateCfg.getDefenseUnitCategoryId(), gcData) ?? Lang_Constants.UndefinedError),
            extra: `${Helpers_Text.getSignedNumText(tile.getDefenseAmount())}%`,
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0088),
            canModify: isCustomBuilding && canCheat,
            unitTypeList: tile.getDefenseUnitTypeArray() ?? [],
        });
    }

    if ((tile.getIncomePerTurn() !== 0) || isCustomBuilding) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.Income,
            title: Lang_Utils.getText(Lang_TextType.TextType.Income),
            value: String(tile.getIncomePerTurn()),
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0086),
            canModify: isCustomBuilding && canCheat,
        });
    }

    if ((tile.getCfgVisionRange() !== 0) || tile.getIsVisionEnabledForAllPlayers() || isCustomBuilding) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.Vision,
            title: Lang_Utils.getText(Lang_TextType.TextType.VisionRange),
            value: String(tile.getCfgVisionRange()),
            extra: tile.getIsVisionEnabledForAllPlayers() ? Lang_Utils.getText(Lang_TextType.TextType.B1130) : undefined,
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0082),
            canModify: isCustomBuilding && canCheat,
        });
    }

    if ((templateCfg.getHideUnitCategoryId() != null) || isCustomBuilding) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.HideUnitCategory,
            title: Lang_Utils.getText(Lang_TextType.TextType.HidableUnits),
            value: isCustomBuilding
                ? String(tile.getHideUnitTypeArray()?.length ?? 0)
                : (Lang_Utils.getUnitCategoryName(templateCfg.getHideUnitCategoryId() ?? 0, gcData) ?? Lang_Constants.UndefinedError),
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0079),
            canModify: isCustomBuilding && canCheat,
            unitTypeList: tile.getHideUnitTypeArray() ?? [],
        });
    }

    if ((templateCfg.getProduceUnitCategoryId() != null) || isCustomBuilding) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.ProduceUnitCategory,
            title: Lang_Utils.getText(Lang_TextType.TextType.ProducibleUnits),
            value: isCustomBuilding
                ? String(tile.getRegularProducibleUnitTypeArray()?.length ?? 0)
                : (Lang_Utils.getUnitCategoryName(templateCfg.getProduceUnitCategoryId() ?? 0, gcData) ?? Lang_Constants.UndefinedError),
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0074),
            canModify: isCustomBuilding && canCheat,
            unitTypeList: tile.getRegularProducibleUnitTypeArray() ?? [],
        });
    }

    if ((tile.getGlobalAttackBonus() !== 0) || (tile.getGlobalDefenseBonus() !== 0) || isCustomBuilding) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.GlobalBonus,
            title: Lang_Utils.getText(Lang_TextType.TextType.B0359),
            value: `${tile.getGlobalAttackBonus()} / ${tile.getGlobalDefenseBonus()}`,
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0068),
            canModify: isCustomBuilding && canCheat,
        });
    }

    if ((templateCfg.getRepairUnitCategoryId() !== Units_Constants.CategoryId.None) || isCustomBuilding) {
        const repairHp = tile.getRepairNormalizedHp();
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.RepairUnitCategory,
            title: Lang_Utils.getText(Lang_TextType.TextType.RepairableUnits),
            value: isCustomBuilding
                ? String(tile.getRepairUnitTypeArray()?.length ?? 0)
                : (Lang_Utils.getUnitCategoryName(templateCfg.getRepairUnitCategoryId() ?? 0, gcData) ?? Lang_Constants.UndefinedError),
            extra: repairHp == null ? "--" : Helpers_Text.getSignedNumText(repairHp * 10),
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0065),
            canModify: isCustomBuilding && canCheat,
            unitTypeList: tile.getRepairUnitTypeArray() ?? [],
        });
    }

    if (Boolean(templateCfg.getBlockEnemyUnitCategoryId()) || isCustomBuilding) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.BlockEnemyUnit,
            title: Lang_Utils.getText(Lang_TextType.TextType.BlockableEnemyUnits),
            value: isCustomBuilding
                ? String(tile.getBlockEnemyUnitTypeArray()?.length ?? 0)
                : (Lang_Utils.getUnitCategoryName(templateCfg.getBlockEnemyUnitCategoryId() ?? 0, gcData) ?? Lang_Constants.UndefinedError),
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0012),
            canModify: isCustomBuilding && canCheat,
            unitTypeList: tile.getBlockEnemyUnitTypeArray() ?? [],
        });
    }

    if (Boolean(templateCfg.getCoBoardUnitCategoryId()) || isCustomBuilding) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.CoBoardUnit,
            title: Lang_Utils.getText(Lang_TextType.TextType.CoBoardableUnit),
            value: isCustomBuilding
                ? String(tile.getCoBoardUnitTypeArray()?.length ?? 0)
                : (Lang_Utils.getUnitCategoryName(templateCfg.getCoBoardUnitCategoryId() ?? 0, gcData) ?? Lang_Constants.UndefinedError),
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0011),
            canModify: isCustomBuilding && canCheat,
            unitTypeList: tile.getCoBoardUnitTypeArray() ?? [],
        });
    }

    if (tile.getMaxHp() != null) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.Hp,
            title: Lang_Utils.getText(Lang_TextType.TextType.Hp),
            value: `${tile.getCurrentHp()} / ${tile.getMaxHp() ?? "--"}`,
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0059),
            canModify: canCheat,
        });
    }

    if ((tile.getMaxCapturePoint() != null) || isCustomBuilding) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.CapturePoint,
            title: Lang_Utils.getText(Lang_TextType.TextType.CapturePoint),
            value: `${tile.getCurrentCapturePoint()} / ${tile.getMaxCapturePoint() ?? "--"}`,
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0052),
            canModify: canCheat,
        });
    }

    if (tile.getIsDefeatedOnCapture() || isCustomBuilding) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.IsDefeatedOnCapture,
            title: Lang_Utils.getText(Lang_TextType.TextType.DefeatIfCaptured),
            value: tile.getIsDefeatedOnCapture() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No),
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0077),
            canModify: isCustomBuilding && canCheat,
        });
    }

    if (tile.getMaxBuildPoint() != null) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.BuildPoint,
            title: Lang_Utils.getText(Lang_TextType.TextType.BuildPoint),
            value: `${tile.getCurrentBuildPoint()} / ${tile.getMaxBuildPoint() ?? "--"}`,
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0051),
            canModify: canCheat,
        });
    }

    rows.push({
        infoType: Tiles_Constants_Common.InfoTypeId.IsHighlighted,
        title: Lang_Utils.getText(Lang_TextType.TextType.B0847),
        value: tile.getIsHighlighted() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No),
        helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0050),
        canModify: canCheat,
    });

    const buffCount = tile.getUnfixedBuffList()?.length ?? 0;
    rows.push({
        infoType: Tiles_Constants_Common.InfoTypeId.Buff,
        title: Lang_Utils.getText(Lang_TextType.TextType.AbnormalStates),
        value: buffCount > 0 ? String(buffCount) : "--",
        helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0737),
        canModify: canCheat,
        isBuffRow: true,
    });

    const crystal = tile.getFinalCrystalData();
    if (crystal != null) {
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.CrystalRadius,
            title: Lang_Utils.getText(Lang_TextType.TextType.EffectiveRadius),
            value: String(crystal.getRadius()),
            canModify: canCheat && isCustomCrystal,
        });
        if (isCustomCrystal) {
            rows.push(
                { infoType: Tiles_Constants_Common.InfoTypeId.CrystalPriority, title: Lang_Utils.getText(Lang_TextType.TextType.Priority), value: String(crystal.getPriority()), canModify: canCheat },
                { infoType: Tiles_Constants_Common.InfoTypeId.CrystalCanAffectSelf, title: Lang_Utils.getText(Lang_TextType.TextType.AffectOwner), value: crystal.getCanAffectSelf() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No), canModify: canCheat },
                { infoType: Tiles_Constants_Common.InfoTypeId.CrystalCanAffectAlly, title: Lang_Utils.getText(Lang_TextType.TextType.AffectAlly), value: crystal.getCanAffectAlly() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No), canModify: canCheat },
                { infoType: Tiles_Constants_Common.InfoTypeId.CrystalCanAffectEnemy, title: Lang_Utils.getText(Lang_TextType.TextType.AffectEnemy), value: crystal.getCanAffectEnemy() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No), canModify: canCheat },
                { infoType: Tiles_Constants_Common.InfoTypeId.CrystalDeltaFund, title: Lang_Utils.getText(Lang_TextType.TextType.FundOffset), value: String(crystal.getOffsetFund()), canModify: canCheat },
                { infoType: Tiles_Constants_Common.InfoTypeId.CrystalDeltaEnergyPercentage, title: Lang_Utils.getText(Lang_TextType.TextType.CoEnergyOffset$), value: String(crystal.getOffsetEnergyPercentage()), canModify: canCheat },
            );
        }
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.CrystalDeltaHp,
            title: Lang_Utils.getText(Lang_TextType.TextType.UnitsHpOffset),
            value: String(crystal.getOffsetHp()),
            extra: crystal.getCanBeFatal() ? Lang_Utils.getText(Lang_TextType.TextType.CanBeFatal) : undefined,
            canModify: canCheat && isCustomCrystal,
        });
        if (isCustomCrystal) {
            rows.push(
                { infoType: Tiles_Constants_Common.InfoTypeId.CrystalDeltaFuelPercentage, title: Lang_Utils.getText(Lang_TextType.TextType.UnitsFuelOffset$), value: String(crystal.getOffsetFuelPercentage()), canModify: canCheat },
                { infoType: Tiles_Constants_Common.InfoTypeId.CrystalDeltaPrimaryAmmoPercentage, title: Lang_Utils.getText(Lang_TextType.TextType.UnitsPriAmmoOffset$), value: String(crystal.getOffsetPrimaryAmmoPercentage()), canModify: canCheat },
            );
        }
    }

    const cannon = tile.getFinalCannonData();
    if (cannon != null) {
        if (isCustomCannon || mapWeaponType === Tiles_Constants_MapWeapon.TypeId.CannonUp) {
            rows.push({ infoType: Tiles_Constants_Common.InfoTypeId.CannonRangeForUp, title: Lang_Utils.getText(Lang_TextType.TextType.RangeUp), value: String(cannon.getRangeForUp()), canModify: canCheat && isCustomWeapon });
        }
        if (isCustomCannon || mapWeaponType === Tiles_Constants_MapWeapon.TypeId.CannonRight) {
            rows.push({ infoType: Tiles_Constants_Common.InfoTypeId.CannonRangeForRight, title: Lang_Utils.getText(Lang_TextType.TextType.RangeRight), value: String(cannon.getRangeForRight()), canModify: canCheat && isCustomWeapon });
        }
        if (isCustomCannon || mapWeaponType === Tiles_Constants_MapWeapon.TypeId.CannonDown) {
            rows.push({ infoType: Tiles_Constants_Common.InfoTypeId.CannonRangeForDown, title: Lang_Utils.getText(Lang_TextType.TextType.RangeDown), value: String(cannon.getRangeForDown()), canModify: canCheat && isCustomWeapon });
        }
        if (isCustomCannon || mapWeaponType === Tiles_Constants_MapWeapon.TypeId.CannonLeft) {
            rows.push({ infoType: Tiles_Constants_Common.InfoTypeId.CannonRangeForLeft, title: Lang_Utils.getText(Lang_TextType.TextType.RangeLeft), value: String(cannon.getRangeForLeft()), canModify: canCheat && isCustomWeapon });
        }
        if (isCustomCannon) {
            rows.push(
                { infoType: Tiles_Constants_Common.InfoTypeId.CannonPriority, title: Lang_Utils.getText(Lang_TextType.TextType.Priority), value: String(cannon.getPriority()), canModify: canCheat && isCustomWeapon },
                { infoType: Tiles_Constants_Common.InfoTypeId.CannonMaxTargetCount, title: Lang_Utils.getText(Lang_TextType.TextType.MaxTargets), value: String(cannon.getMaxTargetCount()), canModify: canCheat && isCustomWeapon },
                { infoType: Tiles_Constants_Common.InfoTypeId.CannonCanAffectSelf, title: Lang_Utils.getText(Lang_TextType.TextType.AffectOwner), value: cannon.getCanAffectSelf() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No), canModify: canCheat && isCustomWeapon },
                { infoType: Tiles_Constants_Common.InfoTypeId.CannonCanAffectAlly, title: Lang_Utils.getText(Lang_TextType.TextType.AffectAlly), value: cannon.getCanAffectAlly() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No), canModify: canCheat && isCustomWeapon },
                { infoType: Tiles_Constants_Common.InfoTypeId.CannonCanAffectEnemy, title: Lang_Utils.getText(Lang_TextType.TextType.AffectEnemy), value: cannon.getCanAffectEnemy() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No), canModify: canCheat && isCustomWeapon },
            );
        }
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.CannonDeltaHp,
            title: Lang_Utils.getText(Lang_TextType.TextType.UnitsHpOffset),
            value: String(cannon.getOffsetHp()),
            extra: cannon.getCanBeFatal() ? Lang_Utils.getText(Lang_TextType.TextType.CanBeFatal) : undefined,
            canModify: canCheat && isCustomWeapon,
        });
        if (isCustomCannon) {
            rows.push(
                { infoType: Tiles_Constants_Common.InfoTypeId.CannonDeltaFuelPercentage, title: Lang_Utils.getText(Lang_TextType.TextType.UnitsFuelOffset$), value: String(cannon.getOffsetFuelPercentage()), canModify: canCheat && isCustomWeapon },
                { infoType: Tiles_Constants_Common.InfoTypeId.CannonDeltaPrimaryAmmoPercentage, title: Lang_Utils.getText(Lang_TextType.TextType.UnitsPriAmmoOffset$), value: String(cannon.getOffsetPrimaryAmmoPercentage()), canModify: canCheat && isCustomWeapon },
            );
        }
    }

    const laser = tile.getFinalLaserTurretData();
    if (laser != null) {
        if (isCustomLaser || mapWeaponType === Tiles_Constants_MapWeapon.TypeId.LaserTurret) {
            rows.push(
                { infoType: Tiles_Constants_Common.InfoTypeId.LaserTurretRangeForUp, title: Lang_Utils.getText(Lang_TextType.TextType.RangeUp), value: String(laser.getRangeForUp()), canModify: canCheat && isCustomWeapon },
                { infoType: Tiles_Constants_Common.InfoTypeId.LaserTurretRangeForRight, title: Lang_Utils.getText(Lang_TextType.TextType.RangeRight), value: String(laser.getRangeForRight()), canModify: canCheat && isCustomWeapon },
                { infoType: Tiles_Constants_Common.InfoTypeId.LaserTurretRangeForDown, title: Lang_Utils.getText(Lang_TextType.TextType.RangeDown), value: String(laser.getRangeForDown()), canModify: canCheat && isCustomWeapon },
                { infoType: Tiles_Constants_Common.InfoTypeId.LaserTurretRangeForLeft, title: Lang_Utils.getText(Lang_TextType.TextType.RangeLeft), value: String(laser.getRangeForLeft()), canModify: canCheat && isCustomWeapon },
            );
        }
        if (isCustomLaser) {
            rows.push(
                { infoType: Tiles_Constants_Common.InfoTypeId.LaserTurretPriority, title: Lang_Utils.getText(Lang_TextType.TextType.Priority), value: String(laser.getPriority()), canModify: canCheat && isCustomWeapon },
                { infoType: Tiles_Constants_Common.InfoTypeId.LaserTurretCanAffectSelf, title: Lang_Utils.getText(Lang_TextType.TextType.AffectOwner), value: laser.getCanAffectSelf() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No), canModify: canCheat && isCustomWeapon },
                { infoType: Tiles_Constants_Common.InfoTypeId.LaserTurretCanAffectAlly, title: Lang_Utils.getText(Lang_TextType.TextType.AffectAlly), value: laser.getCanAffectAlly() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No), canModify: canCheat && isCustomWeapon },
                { infoType: Tiles_Constants_Common.InfoTypeId.LaserTurretCanAffectEnemy, title: Lang_Utils.getText(Lang_TextType.TextType.AffectEnemy), value: laser.getCanAffectEnemy() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No), canModify: canCheat && isCustomWeapon },
            );
        }
        rows.push({
            infoType: Tiles_Constants_Common.InfoTypeId.LaserTurretDeltaHp,
            title: Lang_Utils.getText(Lang_TextType.TextType.UnitsHpOffset),
            value: String(laser.getOffsetHp()),
            extra: laser.getCanBeFatal() ? Lang_Utils.getText(Lang_TextType.TextType.CanBeFatal) : undefined,
            canModify: canCheat && isCustomWeapon,
        });
        if (isCustomLaser) {
            rows.push(
                { infoType: Tiles_Constants_Common.InfoTypeId.LaserTurretDeltaFuelPercentage, title: Lang_Utils.getText(Lang_TextType.TextType.UnitsFuelOffset$), value: String(laser.getOffsetFuelPercentage()), canModify: canCheat && isCustomWeapon },
                { infoType: Tiles_Constants_Common.InfoTypeId.LaserTurretDeltaPrimaryAmmoPercentage, title: Lang_Utils.getText(Lang_TextType.TextType.UnitsPriAmmoOffset$), value: String(laser.getOffsetPrimaryAmmoPercentage()), canModify: canCheat && isCustomWeapon },
            );
        }
    }

    return rows;
}

export function buildTileMoveCostRows(tile: Tiles_Tile.Tile): TileMoveCostRowSpec[] {
    const gcData = tile.getGameConfig();
    const moveCostCfg = Helpers_Misc.getExisted(gcData.getMoveCostCfg(tile.getTileTypeId()));
    return gcData.getAllUnitTypeArray()
        .slice()
        .sort((a, b) => a - b)
        .map(unitType => ({
            unitType,
            cost: moveCostCfg[Helpers_Misc.getExisted(gcData.getUnitTemplateCfg(unitType)?.getMoveTypeId())].getCost() ?? null,
        }));
}

export function buildTileDamageRows(tile: Tiles_Tile.Tile): TileDamageRowSpec[] {
    const gcData = tile.getGameConfig();
    const targetArmorType = Helpers_Misc.getExisted(gcData.getTileTemplateCfg(tile.getTileTypeId())?.getArmorTypeId());
    return gcData.getAllUnitTypeArray().map(unitType => {
        const attackCfg = Helpers_Misc.getExisted(gcData.getDamageChartCfgs(unitType));
        return {
            unitType,
            primaryDamage: attackCfg[targetArmorType][Units_Constants.WeaponTypeId.Primary].getDamage() ?? null,
            secondaryDamage: attackCfg[targetArmorType][Units_Constants.WeaponTypeId.Secondary].getDamage() ?? null,
        };
    });
}

function _editOffsetHpAndFatal(
    currentHpOffset: number,
    canBeFatal: boolean,
    minValue: number,
    maxValue: number,
    apply: (offsetHp: number, nextFatal: boolean) => void,
): void {
    UiBridges_AppUiBridge.inputInteger({
        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.UnitsHpOffset),
        currentValue: currentHpOffset,
        minValue,
        maxValue,
        callback: value => {
            UiBridges_AppUiBridge.showConfirm({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.CanBeFatal),
                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0958),
                getTextForConfirm: () => `${Lang_Utils.getText(Lang_TextType.TextType.Yes)}${canBeFatal ? `(${Lang_Utils.getText(Lang_TextType.TextType.B1379)})` : ""}`,
                getTextForCancel: () => `${Lang_Utils.getText(Lang_TextType.TextType.No)}${!canBeFatal ? `(${Lang_Utils.getText(Lang_TextType.TextType.B1379)})` : ""}`,
                callback: () => apply(value, true),
                callbackOnCancel: () => apply(value, false),
            });
        },
    });
}

export function modifyTileInfoField(
    war: BaseWar_Model_War.War,
    tile: Tiles_Tile.Tile,
    infoType: Tiles_Constants_Common.InfoTypeId,
    onMutated: () => void,
): void {
    const gcData = tile.getGameConfig();

    const applyWeapon = (fn: () => void): void => {
        fn();
        tile.flushDataToView();
        onMutated();
    };

    switch (infoType) {
        case Tiles_Constants_Common.InfoTypeId.Buff:
            void openPanelOrLegacyUnsafe("BwTileBuffListPanel", {
                tile,
                canModify: war.getCanCheat(),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.IsHighlighted:
            tile.setIsHighlighted(!tile.getIsHighlighted(), true);
            tile.flushDataToView();
            onMutated();
            return;
        case Tiles_Constants_Common.InfoTypeId.DefenseBonus: {
            const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
            void openPanelOrLegacy("CommonChooseMultiUnitTypePanel", {
                currentUnitTypeArray: data.getDefenseUnitTypeArray(),
                availableUnitTypeArray: gcData.getAllUnitTypeArray(),
                gameConfig: gcData,
                callbackOnConfirm: newUnitTypeArray => {
                    UiBridges_AppUiBridge.inputInteger({
                        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.DefBonus$),
                        minValue: Tiles_Constants_CustomLimits.Building.DefenseAmount.MinValue,
                        maxValue: Tiles_Constants_CustomLimits.Building.DefenseAmount.MaxValue,
                        currentValue: tile.getDefenseAmount(),
                        callback: newDefenseAmount => {
                            data.setDefenseUnitTypeArray(newUnitTypeArray);
                            data.setDefenseAmount(newUnitTypeArray.length ? newDefenseAmount : 0);
                            tile.setCustomBuildingData(data);
                            onMutated();
                        },
                    });
                },
            });
            return;
        }
        case Tiles_Constants_Common.InfoTypeId.Income:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.Income),
                minValue: Tiles_Constants_CustomLimits.Building.IncomePerTurn.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Building.IncomePerTurn.MaxValue,
                currentValue: tile.getIncomePerTurn(),
                callback: v => {
                    const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
                    data.setIncomePerTurn(v);
                    tile.setCustomBuildingData(data);
                    onMutated();
                },
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.Vision:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.VisionRange),
                minValue: Tiles_Constants_CustomLimits.Building.VisionRange.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Building.VisionRange.MaxValue,
                currentValue: tile.getCfgVisionRange(),
                callback: newRange => {
                    const finish = (isGlobal: boolean): void => {
                        const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
                        data.setVisionRange(newRange);
                        data.setIsVisionEnabledForAllPlayers(isGlobal);
                        tile.setCustomBuildingData(data);
                        war.updateTilesAndUnitsOnVisibilityChanged(false);
                        onMutated();
                    };
                    UiBridges_AppUiBridge.showConfirm({
                        getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0018),
                        getTextForConfirm: () => Lang_Utils.getText(Lang_TextType.TextType.Yes),
                        getTextForCancel: () => Lang_Utils.getText(Lang_TextType.TextType.No),
                        callback: () => finish(false),
                        callbackOnCancel: () => finish(true),
                    });
                },
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.HideUnitCategory:
            void openPanelOrLegacy("CommonChooseMultiUnitTypePanel", {
                currentUnitTypeArray: tile.getHideUnitTypeArray() ?? [],
                availableUnitTypeArray: gcData.getAllUnitTypeArray(),
                gameConfig: gcData,
                callbackOnConfirm: unitTypeArray => {
                    const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
                    data.setHideUnitTypeArray(unitTypeArray);
                    tile.setCustomBuildingData(data);
                    war.updateTilesAndUnitsOnVisibilityChanged(false);
                    onMutated();
                },
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.IsDefeatedOnCapture: {
            const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
            data.setIsDefeatedOnCapture(!data.getIsDefeatedOnCapture());
            tile.setCustomBuildingData(data);
            onMutated();
            return;
        }
        case Tiles_Constants_Common.InfoTypeId.ProduceUnitCategory:
            void openPanelOrLegacy("CommonChooseMultiUnitTypePanel", {
                currentUnitTypeArray: tile.getRegularProducibleUnitTypeArray() ?? [],
                availableUnitTypeArray: gcData.getAllUnitTypeArray(),
                gameConfig: gcData,
                callbackOnConfirm: unitTypeArray => {
                    const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
                    data.setProduceUnitTypeArray(unitTypeArray);
                    tile.setCustomBuildingData(data);
                    onMutated();
                },
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.GlobalBonus:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0183),
                minValue: Tiles_Constants_CustomLimits.Building.GlobalAttackBonus.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Building.GlobalAttackBonus.MaxValue,
                currentValue: tile.getGlobalAttackBonus(),
                callback: atk => {
                    UiBridges_AppUiBridge.inputInteger({
                        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.DefBonus$),
                        minValue: Tiles_Constants_CustomLimits.Building.GlobalAttackBonus.MinValue,
                        maxValue: Tiles_Constants_CustomLimits.Building.GlobalAttackBonus.MaxValue,
                        currentValue: tile.getGlobalDefenseBonus(),
                        callback: def => {
                            const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
                            data.setGlobalAttackBonus(atk);
                            data.setGlobalDefenseBonus(def);
                            tile.setCustomBuildingData(data);
                            onMutated();
                        },
                    });
                },
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.RepairUnitCategory:
            void openPanelOrLegacy("CommonChooseMultiUnitTypePanel", {
                currentUnitTypeArray: tile.getRepairUnitTypeArray() ?? [],
                availableUnitTypeArray: gcData.getAllUnitTypeArray(),
                gameConfig: gcData,
                callbackOnConfirm: unitTypeArray => {
                    if (unitTypeArray.length === 0) {
                        const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
                        data.setRepairUnitTypeArray(unitTypeArray);
                        data.setRepairNormalizedHp(null);
                        tile.setCustomBuildingData(data);
                        onMutated();
                        return;
                    }
                    UiBridges_AppUiBridge.inputInteger({
                        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.Hp),
                        currentValue: tile.getRepairNormalizedHp() ?? -1,
                        minValue: -1,
                        maxValue: Tiles_Constants_CustomLimits.Building.RepairNormalizedHp.MaxValue,
                        callback: val => {
                            const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
                            data.setRepairUnitTypeArray(unitTypeArray);
                            data.setRepairNormalizedHp(val < 0 ? null : val);
                            tile.setCustomBuildingData(data);
                            onMutated();
                        },
                    });
                },
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.BlockEnemyUnit:
            void openPanelOrLegacy("CommonChooseMultiUnitTypePanel", {
                currentUnitTypeArray: tile.getBlockEnemyUnitTypeArray() ?? [],
                availableUnitTypeArray: gcData.getAllUnitTypeArray(),
                gameConfig: gcData,
                callbackOnConfirm: unitTypeArray => {
                    const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
                    data.setBlockEnemyUnitTypeArray(unitTypeArray);
                    tile.setCustomBuildingData(data);
                    onMutated();
                },
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CoBoardUnit:
            void openPanelOrLegacy("CommonChooseMultiUnitTypePanel", {
                currentUnitTypeArray: tile.getCoBoardUnitTypeArray() ?? [],
                availableUnitTypeArray: gcData.getAllUnitTypeArray(),
                gameConfig: gcData,
                callbackOnConfirm: unitTypeArray => {
                    const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
                    data.setUnitTypeArrayForCoBoard(unitTypeArray);
                    tile.setCustomBuildingData(data);
                    onMutated();
                },
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.Hp:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.Hp),
                currentValue: tile.getCurrentHp(),
                minValue: 0,
                maxValue: tile.getMaxHp() ?? 0,
                callback: v => applyWeapon(() => tile.setCurrentHp(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CapturePoint: {
            const currentValue = tile.getCurrentCapturePoint();
            if (tile.getIsCustomizableBuilding()) {
                UiBridges_AppUiBridge.inputNullableInteger({
                    getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.MaxCapturePoint),
                    currentValue: tile.getMaxCapturePoint(),
                    minValue: 0,
                    maxValue: Tiles_Constants_CustomLimits.Building.MaxCapturePoint.MaxValue,
                    callback: newMax => {
                        if (newMax == null) {
                            const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
                            data.setMaxCapturePoint(null);
                            tile.setCustomBuildingData(data);
                            tile.setCurrentCapturePoint(0);
                            onMutated();
                            return;
                        }
                        UiBridges_AppUiBridge.inputInteger({
                            getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.CapturePoint),
                            currentValue,
                            minValue: 0,
                            maxValue: newMax,
                            callback: newCur => {
                                const data = tile.getCustomBuildingData() ?? new TileCustomBuildingData();
                                data.setMaxCapturePoint(newMax);
                                tile.setCustomBuildingData(data);
                                tile.setCurrentCapturePoint(newCur);
                                onMutated();
                            },
                        });
                    },
                });
            } else {
                UiBridges_AppUiBridge.inputInteger({
                    getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.CapturePoint),
                    currentValue,
                    minValue: 0,
                    maxValue: tile.getMaxCapturePoint() ?? 0,
                    callback: v => {
                        tile.setCurrentCapturePoint(v);
                        onMutated();
                    },
                });
            }
            return;
        }
        case Tiles_Constants_Common.InfoTypeId.BuildPoint:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.BuildPoint),
                currentValue: tile.getCurrentBuildPoint(),
                minValue: Tiles_Constants_CustomLimits.Common.CurrentBuildPoint.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Common.CurrentBuildPoint.MaxValue,
                callback: v => applyWeapon(() => tile.setCurrentBuildPoint(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CrystalRadius:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.EffectiveRadius),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCrystalData()).getRadius(),
                minValue: Tiles_Constants_CustomLimits.Crystal.Radius.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Crystal.Radius.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCrystalRadius(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CrystalPriority:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.Priority),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCrystalData()).getPriority(),
                minValue: Tiles_Constants_CustomLimits.Crystal.Priority.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Crystal.Priority.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCrystalPriority(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CrystalCanAffectSelf:
            applyWeapon(() => tile.setCustomCrystalCanAffectSelf(!Helpers_Misc.getExisted(tile.getFinalCrystalData()).getCanAffectSelf()));
            return;
        case Tiles_Constants_Common.InfoTypeId.CrystalCanAffectAlly:
            applyWeapon(() => tile.setCustomCrystalCanAffectAlly(!Helpers_Misc.getExisted(tile.getFinalCrystalData()).getCanAffectAlly()));
            return;
        case Tiles_Constants_Common.InfoTypeId.CrystalCanAffectEnemy:
            applyWeapon(() => tile.setCustomCrystalCanAffectEnemy(!Helpers_Misc.getExisted(tile.getFinalCrystalData()).getCanAffectEnemy()));
            return;
        case Tiles_Constants_Common.InfoTypeId.CrystalDeltaFund:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.FundOffset),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCrystalData()).getOffsetFund(),
                minValue: Tiles_Constants_CustomLimits.Crystal.OffsetFund.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Crystal.OffsetFund.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCrystalDeltaFund(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CrystalDeltaEnergyPercentage:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.CoEnergyOffset$),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCrystalData()).getOffsetEnergyPercentage(),
                minValue: Tiles_Constants_CustomLimits.Crystal.OffsetEnergyPercentage.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Crystal.OffsetEnergyPercentage.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCrystalDeltaEnergyPercentage(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CrystalDeltaHp: {
            const c = Helpers_Misc.getExisted(tile.getFinalCrystalData());
            _editOffsetHpAndFatal(
                c.getOffsetHp(),
                c.getCanBeFatal(),
                Tiles_Constants_CustomLimits.Crystal.OffsetHp.MinValue,
                Tiles_Constants_CustomLimits.Crystal.OffsetHp.MaxValue,
                (hp, fatal) => applyWeapon(() => {
                    tile.setCustomCrystalOffsetHp(hp);
                    tile.setCustomCrystalCanBeFatal(fatal);
                }),
            );
            return;
        }
        case Tiles_Constants_Common.InfoTypeId.CrystalDeltaFuelPercentage:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.UnitsFuelOffset$),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCrystalData()).getOffsetFuelPercentage(),
                minValue: Tiles_Constants_CustomLimits.Crystal.OffsetFuelPercentage.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Crystal.OffsetFuelPercentage.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCrystalDeltaFuelPercentage(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CrystalDeltaPrimaryAmmoPercentage:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.UnitsPriAmmoOffset$),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCrystalData()).getOffsetPrimaryAmmoPercentage(),
                minValue: Tiles_Constants_CustomLimits.Crystal.OffsetPrimaryAmmoPercentage.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Crystal.OffsetPrimaryAmmoPercentage.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCrystalDeltaPrimaryAmmoPercentage(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CannonRangeForUp:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RangeUp),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCannonData()).getRangeForUp(),
                minValue: Tiles_Constants_CustomLimits.Cannon.RangeForUp.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Cannon.RangeForUp.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCannonRangeForUp(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CannonRangeForRight:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RangeRight),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCannonData()).getRangeForRight(),
                minValue: Tiles_Constants_CustomLimits.Cannon.RangeForRight.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Cannon.RangeForRight.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCannonRangeForRight(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CannonRangeForDown:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RangeDown),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCannonData()).getRangeForDown(),
                minValue: Tiles_Constants_CustomLimits.Cannon.RangeForDown.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Cannon.RangeForDown.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCannonRangeForDown(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CannonRangeForLeft:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RangeLeft),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCannonData()).getRangeForLeft(),
                minValue: Tiles_Constants_CustomLimits.Cannon.RangeForLeft.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Cannon.RangeForLeft.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCannonRangeForLeft(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CannonPriority:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.Priority),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCannonData()).getPriority(),
                minValue: Tiles_Constants_CustomLimits.Cannon.Priority.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Cannon.Priority.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCannonPriority(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CannonMaxTargetCount:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.MaxTargets),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCannonData()).getMaxTargetCount(),
                minValue: Tiles_Constants_CustomLimits.Cannon.MaxTargetCount.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Cannon.MaxTargetCount.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCannonMaxTargetCount(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CannonCanAffectSelf:
            applyWeapon(() => tile.setCustomCannonCanAffectSelf(!Helpers_Misc.getExisted(tile.getFinalCannonData()).getCanAffectSelf()));
            return;
        case Tiles_Constants_Common.InfoTypeId.CannonCanAffectAlly:
            applyWeapon(() => tile.setCustomCannonCanAffectAlly(!Helpers_Misc.getExisted(tile.getFinalCannonData()).getCanAffectAlly()));
            return;
        case Tiles_Constants_Common.InfoTypeId.CannonCanAffectEnemy:
            applyWeapon(() => tile.setCustomCannonCanAffectEnemy(!Helpers_Misc.getExisted(tile.getFinalCannonData()).getCanAffectEnemy()));
            return;
        case Tiles_Constants_Common.InfoTypeId.CannonDeltaHp: {
            const c = Helpers_Misc.getExisted(tile.getFinalCannonData());
            _editOffsetHpAndFatal(
                c.getOffsetHp(),
                c.getCanBeFatal(),
                Tiles_Constants_CustomLimits.Cannon.OffsetHp.MinValue,
                Tiles_Constants_CustomLimits.Cannon.OffsetHp.MaxValue,
                (hp, fatal) => applyWeapon(() => {
                    tile.setCustomCannonOffsetHp(hp);
                    tile.setCustomCannonCanBeFatal(fatal);
                }),
            );
            return;
        }
        case Tiles_Constants_Common.InfoTypeId.CannonDeltaFuelPercentage:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.UnitsFuelOffset$),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCannonData()).getOffsetFuelPercentage(),
                minValue: Tiles_Constants_CustomLimits.Cannon.OffsetFuelPercentage.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Cannon.OffsetFuelPercentage.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCannonDeltaFuelPercentage(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.CannonDeltaPrimaryAmmoPercentage:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.UnitsPriAmmoOffset$),
                currentValue: Helpers_Misc.getExisted(tile.getFinalCannonData()).getOffsetPrimaryAmmoPercentage(),
                minValue: Tiles_Constants_CustomLimits.Cannon.OffsetPrimaryAmmoPercentage.MinValue,
                maxValue: Tiles_Constants_CustomLimits.Cannon.OffsetPrimaryAmmoPercentage.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomCannonDeltaPrimaryAmmoPercentage(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.LaserTurretRangeForUp:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RangeUp),
                currentValue: Helpers_Misc.getExisted(tile.getFinalLaserTurretData()).getRangeForUp(),
                minValue: Tiles_Constants_CustomLimits.LaserTurret.RangeForUp.MinValue,
                maxValue: Tiles_Constants_CustomLimits.LaserTurret.RangeForUp.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomLaserTurretRangeForUp(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.LaserTurretRangeForRight:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RangeRight),
                currentValue: Helpers_Misc.getExisted(tile.getFinalLaserTurretData()).getRangeForRight(),
                minValue: Tiles_Constants_CustomLimits.LaserTurret.RangeForRight.MinValue,
                maxValue: Tiles_Constants_CustomLimits.LaserTurret.RangeForRight.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomLaserTurretRangeForRight(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.LaserTurretRangeForDown:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RangeDown),
                currentValue: Helpers_Misc.getExisted(tile.getFinalLaserTurretData()).getRangeForDown(),
                minValue: Tiles_Constants_CustomLimits.LaserTurret.RangeForDown.MinValue,
                maxValue: Tiles_Constants_CustomLimits.LaserTurret.RangeForDown.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomLaserTurretRangeForDown(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.LaserTurretRangeForLeft:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.RangeLeft),
                currentValue: Helpers_Misc.getExisted(tile.getFinalLaserTurretData()).getRangeForLeft(),
                minValue: Tiles_Constants_CustomLimits.LaserTurret.RangeForLeft.MinValue,
                maxValue: Tiles_Constants_CustomLimits.LaserTurret.RangeForLeft.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomLaserTurretRangeForLeft(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.LaserTurretPriority:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.Priority),
                currentValue: Helpers_Misc.getExisted(tile.getFinalLaserTurretData()).getPriority(),
                minValue: Tiles_Constants_CustomLimits.LaserTurret.Priority.MinValue,
                maxValue: Tiles_Constants_CustomLimits.LaserTurret.Priority.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomLaserTurretPriority(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.LaserTurretCanAffectSelf:
            applyWeapon(() => tile.setCustomLaserTurretCanAffectSelf(!Helpers_Misc.getExisted(tile.getFinalLaserTurretData()).getCanAffectSelf()));
            return;
        case Tiles_Constants_Common.InfoTypeId.LaserTurretCanAffectAlly:
            applyWeapon(() => tile.setCustomLaserTurretCanAffectAlly(!Helpers_Misc.getExisted(tile.getFinalLaserTurretData()).getCanAffectAlly()));
            return;
        case Tiles_Constants_Common.InfoTypeId.LaserTurretCanAffectEnemy:
            applyWeapon(() => tile.setCustomLaserTurretCanAffectEnemy(!Helpers_Misc.getExisted(tile.getFinalLaserTurretData()).getCanAffectEnemy()));
            return;
        case Tiles_Constants_Common.InfoTypeId.LaserTurretDeltaHp: {
            const l = Helpers_Misc.getExisted(tile.getFinalLaserTurretData());
            _editOffsetHpAndFatal(
                l.getOffsetHp(),
                l.getCanBeFatal(),
                Tiles_Constants_CustomLimits.LaserTurret.OffsetHp.MinValue,
                Tiles_Constants_CustomLimits.LaserTurret.OffsetHp.MaxValue,
                (hp, fatal) => applyWeapon(() => {
                    tile.setCustomLaserTurretOffsetHp(hp);
                    tile.setCustomLaserTurretCanBeFatal(fatal);
                }),
            );
            return;
        }
        case Tiles_Constants_Common.InfoTypeId.LaserTurretDeltaFuelPercentage:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.UnitsFuelOffset$),
                currentValue: Helpers_Misc.getExisted(tile.getFinalLaserTurretData()).getOffsetFuelPercentage(),
                minValue: Tiles_Constants_CustomLimits.LaserTurret.OffsetFuelPercentage.MinValue,
                maxValue: Tiles_Constants_CustomLimits.LaserTurret.OffsetFuelPercentage.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomLaserTurretDeltaFuelPercentage(v)),
            });
            return;
        case Tiles_Constants_Common.InfoTypeId.LaserTurretDeltaPrimaryAmmoPercentage:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.UnitsPriAmmoOffset$),
                currentValue: Helpers_Misc.getExisted(tile.getFinalLaserTurretData()).getOffsetPrimaryAmmoPercentage(),
                minValue: Tiles_Constants_CustomLimits.LaserTurret.OffsetPrimaryAmmoPercentage.MinValue,
                maxValue: Tiles_Constants_CustomLimits.LaserTurret.OffsetPrimaryAmmoPercentage.MaxValue,
                callback: v => applyWeapon(() => tile.setCustomLaserTurretDeltaPrimaryAmmoPercentage(v)),
            });
            return;
    }
}
