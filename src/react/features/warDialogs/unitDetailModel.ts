import {
    ActionPlanners_States_Idle,
    ForceSkins_Utils,
    GameVersions_Constants,
    Helpers_AppEnv,
    Helpers_Misc,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Locations_Utils,
    Notifications_Dispatcher,
    UiBridges_AppUiBridge,
    Units_Constants,
    Units_Unit,
    Units_Utils_Common,
    Units_Utils_Serialization,
    WarTypes_Constants,
    WarTypes_Utils,
    type BaseWar_Model_War,
} from "../../../internal.ts";
import { WeightedGridIndex } from "../../../proto/schema/CommonProto/Structure/WeightedGridIndex.ts";
import { openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";

export const enum UnitInfoRowType {
    Hp,
    ProductionCost,
    EnergyPerNormalizedHp,
    Movement,
    Fuel,
    Promotion,
    AttackRange,
    Vision,
    PrimaryWeaponAmmo,
    BuildMaterial,
    ProduceMaterial,
    FlareAmmo,
    ActionState,
    IsDiving,
    IsCoOnboard,
    LoadUnit,
    Tag,
    AiMode,
    AiWeightedDestination,
    ForbiddenLocations,
    Buff,
}

export interface UnitInfoRowSpec {
    readonly infoType: UnitInfoRowType;
    readonly statId: string;
    readonly title: string;
    readonly value: string;
    readonly extra?: string;
    readonly valueIsNumeric?: boolean;
    readonly extraIsNumeric?: boolean;
    readonly helpTitle?: string;
    readonly helpContent?: string;
    readonly canModify: boolean;
    readonly isBuffRow?: boolean;
}

export interface UnitDamageRowSpec {
    readonly key: string;
    readonly targetUnitType?: number;
    readonly targetTileType?: number;
    readonly primaryAttack: number | null;
    readonly secondaryAttack: number | null;
    readonly primaryDefend: number | null;
    readonly secondaryDefend: number | null;
}

export interface UnitMoveCostRowSpec {
    readonly tileType: number;
    readonly cost: number | null;
}

export function buildUnitInfoRows(war: BaseWar_Model_War.War, unit: Units_Unit.Unit): UnitInfoRowSpec[] {
    const canCheat = WarTypes_Utils.checkCanCheatInWar(war.getWarType());
    const gcData = unit.getGcData();
    const rows: UnitInfoRowSpec[] = [];

    rows.push({
        infoType: UnitInfoRowType.Hp,
        statId: "hp",
        title: Lang_Utils.getText(Lang_TextType.TextType.Hp),
        value: `${unit.getCurrentHp()} / ${unit.getMaxHp()}`,
        canModify: canCheat,
    });
    rows.push({
        infoType: UnitInfoRowType.ProductionCost,
        statId: "cost",
        title: Lang_Utils.getText(Lang_TextType.TextType.B0341),
        value: String(unit.getProductionFinalCost()),
        canModify: false,
    });

    let gameVersion: GameVersions_Constants.TypeName | null;
    try {
        gameVersion = Helpers_AppEnv.getGameVersion();
    } catch {
        gameVersion = null;
    }
    if ((gameVersion === GameVersions_Constants.TypeName.Test) || (gameVersion === GameVersions_Constants.TypeName.Trilogy)) {
        const energy = unit.getTemplateCfg().getEnergyPerNormalizedHp();
        rows.push({
            infoType: UnitInfoRowType.EnergyPerNormalizedHp,
            statId: "energy",
            title: Lang_Utils.getText(Lang_TextType.TextType.B1474),
            value: `${energy * gcData.getTrilogyEnergyGainRateForAttacker() / 100} / ${energy * gcData.getTrilogyEnergyGainRateForDefender() / 100}`,
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.A0984),
            canModify: false,
        });
    }

    rows.push({
        infoType: UnitInfoRowType.Movement,
        statId: "movement",
        title: Lang_Utils.getText(Lang_TextType.TextType.B0340),
        value: String(unit.getFinalMoveRange()),
        extra: Lang_Utils.getMoveTypeName(unit.getMoveTypeId(), gcData) ?? Lang_Constants.UndefinedError,
        extraIsNumeric: false,
        canModify: false,
    });

    const fuelConsumption = unit.getFuelConsumptionPerTurn();
    rows.push({
        infoType: UnitInfoRowType.Fuel,
        statId: "fuel",
        title: Lang_Utils.getText(Lang_TextType.TextType.Fuel),
        value: `${unit.getCurrentFuel()} / ${unit.getMaxFuel()}`,
        extra: fuelConsumption !== 0 ? (fuelConsumption < 0 ? `+${-fuelConsumption}` : `-${fuelConsumption}`) : undefined,
        extraIsNumeric: true,
        canModify: canCheat,
    });

    rows.push({
        infoType: UnitInfoRowType.Promotion,
        statId: "promotion",
        title: Lang_Utils.getText(Lang_TextType.TextType.Promotion),
        value: `${unit.getCurrentPromotion()} / ${unit.getMaxPromotion()}`,
        canModify: canCheat,
    });

    const minRange = unit.getMinAttackRange();
    if (minRange != null) {
        rows.push({
            infoType: UnitInfoRowType.AttackRange,
            statId: "range",
            title: Lang_Utils.getText(Lang_TextType.TextType.B0696),
            value: `${minRange} - ${unit.getFinalMaxAttackRange()}`,
            extra: unit.getFinalCanAttackAfterMoving() ? Lang_Utils.getText(Lang_TextType.TextType.B0697) : undefined,
            extraIsNumeric: false,
            canModify: false,
        });
    }

    rows.push({
        infoType: UnitInfoRowType.Vision,
        statId: "vision",
        title: Lang_Utils.getText(Lang_TextType.TextType.VisionRange),
        value: String(unit.getFinalVisionRange(unit.getVisionInfo(), unit.getGridIndex())),
        canModify: false,
    });

    if (unit.getPrimaryWeaponMaxAmmo() != null) {
        const cur = unit.getPrimaryWeaponCurrentAmmo();
        rows.push({
            infoType: UnitInfoRowType.PrimaryWeaponAmmo,
            statId: "primaryAmmo",
            title: Lang_Utils.getText(Lang_TextType.TextType.PrimaryWeaponAmmo),
            value: cur == null ? "--" : `${cur} / ${unit.getPrimaryWeaponMaxAmmo()}`,
            canModify: canCheat && (cur != null),
        });
    }

    if (unit.getMaxBuildMaterial() != null) {
        const cur = unit.getCurrentBuildMaterial();
        rows.push({
            infoType: UnitInfoRowType.BuildMaterial,
            statId: "buildMaterial",
            title: Lang_Utils.getText(Lang_TextType.TextType.BuildMaterial),
            value: cur == null ? "--" : `${cur} / ${unit.getMaxBuildMaterial()}`,
            canModify: canCheat && (cur != null),
        });
    }

    if (unit.getMaxProduceMaterial() != null) {
        const cur = unit.getCurrentProduceMaterial();
        rows.push({
            infoType: UnitInfoRowType.ProduceMaterial,
            statId: "produceMaterial",
            title: Lang_Utils.getText(Lang_TextType.TextType.ProductionMaterial),
            value: cur == null ? "--" : `${cur} / ${unit.getMaxProduceMaterial()}`,
            extra: cur != null
                ? (Lang_Utils.getUnitName(Helpers_Misc.getExisted(unit.getProduceUnitTypeId()), gcData) ?? Lang_Constants.UndefinedError)
                : undefined,
            extraIsNumeric: false,
            canModify: canCheat && (cur != null),
        });
    }

    if (unit.getFlareMaxAmmo() != null) {
        const cur = unit.getFlareCurrentAmmo();
        rows.push({
            infoType: UnitInfoRowType.FlareAmmo,
            statId: "flareAmmo",
            title: Lang_Utils.getText(Lang_TextType.TextType.FlareAmmo),
            value: cur == null ? "--" : `${cur} / ${unit.getFlareMaxAmmo()}`,
            canModify: canCheat && (cur != null),
        });
    }

    rows.push({
        infoType: UnitInfoRowType.ActionState,
        statId: "actionState",
        title: Lang_Utils.getText(Lang_TextType.TextType.B0367),
        value: Lang_Utils.getUnitActionStateText(unit.getActionState()) ?? Lang_Constants.UndefinedError,
        valueIsNumeric: false,
        canModify: canCheat,
    });

    if (unit.checkIsDiver()) {
        const diveCfg = unit.getTemplateCfg().getDiveCfg();
        rows.push({
            infoType: UnitInfoRowType.IsDiving,
            statId: "isDiving",
            title: Lang_Utils.getText(Lang_TextType.TextType.B0371),
            value: unit.getIsDiving() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No),
            valueIsNumeric: false,
            helpContent: diveCfg
                ? Lang_Utils.getFormattedText(
                    Lang_TextType.TextType.F0208,
                    diveCfg.getDivedFuelConsumption(),
                    diveCfg.getCanBeAttackedByUnitTypeArray().map(v => Lang_Utils.getUnitName(v, gcData)).join(", "),
                )
                : undefined,
            canModify: canCheat,
        });
    }

    rows.push({
        infoType: UnitInfoRowType.IsCoOnboard,
        statId: "isCoOnboard",
        title: Lang_Utils.getText(Lang_TextType.TextType.CoOnboard),
        value: unit.getIsCoOnboard() ? Lang_Utils.getText(Lang_TextType.TextType.Yes) : Lang_Utils.getText(Lang_TextType.TextType.No),
        valueIsNumeric: false,
        canModify: canCheat,
    });

    if (unit.getLoadUnitCategoryId() != null) {
        const maxLoad = unit.getMaxLoadUnitsCount();
        const canShow = !war.getFogMap().checkHasFogCurrently()
            || war.getPlayerManager().getWatcherTeamIndexesForSelf().has(unit.getTeamIndex());
        rows.push({
            infoType: UnitInfoRowType.LoadUnit,
            statId: "loadUnit",
            title: Lang_Utils.getText(Lang_TextType.TextType.B0698),
            value: maxLoad == null ? "--" : `${canShow ? unit.getLoadedUnitsCount() : "??"} / ${maxLoad}`,
            extra: maxLoad != null
                ? (Lang_Utils.getUnitCategoryName(Helpers_Misc.getExisted(unit.getLoadUnitCategoryId()), gcData) ?? Lang_Constants.UndefinedError)
                : undefined,
            extraIsNumeric: false,
            canModify: canCheat,
        });
    }

    const tags = unit.getTagIdArray(true);
    rows.push({
        infoType: UnitInfoRowType.Tag,
        statId: "tag",
        title: Lang_Utils.getText(Lang_TextType.TextType.Tags),
        value: tags.length === 0 ? "--" : tags.join(","),
        canModify: canCheat,
    });

    if ((war.getWarType() === WarTypes_Constants.WarTypeId.Me) || (unit.getPlayer().getUserId() == null)) {
        rows.push({
            infoType: UnitInfoRowType.AiMode,
            statId: "aiMode",
            title: Lang_Utils.getText(Lang_TextType.TextType.AiMode),
            value: Lang_Utils.getUnitAiModeName(unit.getAiMode()) ?? Lang_Constants.UndefinedError,
            valueIsNumeric: false,
            helpTitle: Lang_Utils.getText(Lang_TextType.TextType.AiMode),
            helpContent: Lang_Utils.getText(Lang_TextType.TextType.R0010),
            canModify: canCheat,
        });
        const dest = unit.getAiWeightedDestination();
        rows.push({
            infoType: UnitInfoRowType.AiWeightedDestination,
            statId: "aiDestination",
            title: Lang_Utils.getText(Lang_TextType.TextType.AiDestination),
            value: dest ? `${dest.gridIndex.getX()}, ${dest.gridIndex.getY()} (${dest.weight})` : "--",
            canModify: canCheat,
        });
    }

    const forbidden = Locations_Utils.decode(unit.getForbiddenGroupedLocationIdArray());
    rows.push({
        infoType: UnitInfoRowType.ForbiddenLocations,
        statId: "forbiddenLocations",
        title: Lang_Utils.getText(Lang_TextType.TextType.NoEntryLocations),
        value: forbidden.length === 0 ? "--" : forbidden.join("/"),
        canModify: canCheat,
    });

    const buffCount = unit.getBuffList()?.length ?? 0;
    rows.push({
        infoType: UnitInfoRowType.Buff,
        statId: "buff",
        title: Lang_Utils.getText(Lang_TextType.TextType.AbnormalStates),
        value: buffCount > 0 ? String(buffCount) : "--",
        canModify: canCheat,
        isBuffRow: true,
    });

    return rows;
}

export function buildUnitDamageRows(unit: Units_Unit.Unit): UnitDamageRowSpec[] {
    const gcData = unit.getGcData();
    const attackUnitType = unit.getUnitTypeId();
    const attackCfg = Helpers_Misc.getExisted(gcData.getDamageChartCfgs(attackUnitType));
    const attackerArmorType = Helpers_Misc.getExisted(gcData.getUnitTemplateCfg(attackUnitType)?.getArmorTypeId());
    const result: UnitDamageRowSpec[] = [];

    for (const targetUnitType of gcData.getAllUnitTypeArray()) {
        const targetArmorType = Helpers_Misc.getExisted(gcData.getUnitTemplateCfg(targetUnitType)?.getArmorTypeId());
        const defendCfg = Helpers_Misc.getExisted(gcData.getDamageChartCfgs(targetUnitType));
        result.push({
            key: `u-${targetUnitType}`,
            targetUnitType,
            primaryAttack: attackCfg[targetArmorType][Units_Constants.WeaponTypeId.Primary].getDamage() ?? null,
            secondaryAttack: attackCfg[targetArmorType][Units_Constants.WeaponTypeId.Secondary].getDamage() ?? null,
            primaryDefend: defendCfg[attackerArmorType][Units_Constants.WeaponTypeId.Primary].getDamage() ?? null,
            secondaryDefend: defendCfg[attackerArmorType][Units_Constants.WeaponTypeId.Secondary].getDamage() ?? null,
        });
    }

    for (const targetTileType of gcData.getTileTypeArrayForDamageChart()) {
        const targetArmorType = Helpers_Misc.getExisted(gcData.getTileTemplateCfg(targetTileType)?.getArmorTypeId());
        result.push({
            key: `t-${targetTileType}`,
            targetTileType,
            primaryAttack: attackCfg[targetArmorType][Units_Constants.WeaponTypeId.Primary].getDamage() ?? null,
            secondaryAttack: attackCfg[targetArmorType][Units_Constants.WeaponTypeId.Secondary].getDamage() ?? null,
            primaryDefend: null,
            secondaryDefend: null,
        });
    }
    return result;
}

export function buildUnitMoveCostRows(unit: Units_Unit.Unit): UnitMoveCostRowSpec[] {
    const gcData = unit.getGcData();
    const moveTypeId = Helpers_Misc.getExisted(gcData.getUnitTemplateCfg(unit.getUnitTypeId())?.getMoveTypeId());
    return gcData.getTileTypeArrayForTileChart().map(tileType => ({
        tileType,
        cost: Helpers_Misc.getExisted(gcData.getMoveCostCfg(tileType))[moveTypeId].getCost() ?? null,
    }));
}

export function modifyUnitInfoField(
    war: BaseWar_Model_War.War,
    unit: Units_Unit.Unit,
    infoType: UnitInfoRowType,
    onMutated: () => void,
): void {
    const gcData = unit.getGcData();
    switch (infoType) {
        case UnitInfoRowType.Buff:
            void openPanelOrLegacyUnsafe("BwUnitBuffListPanel", { unit, canModify: war.getCanCheat() });
            return;
        case UnitInfoRowType.ActionState:
            UiBridges_AppUiBridge.showConfirm({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0113),
                callback: () => {
                    const nextState = unit.getActionState() === Units_Constants.ActionStateId.Acted
                        ? Units_Constants.ActionStateId.Idle
                        : Units_Constants.ActionStateId.Acted;
                    unit.setActionState(nextState);
                    unit.flushDataToView();
                    const planner = war.getActionPlanner();
                    if (planner) {
                        ActionPlanners_States_Idle.Idle.getInstance().apply(planner);
                    }
                    onMutated();
                },
            });
            return;
        case UnitInfoRowType.Hp:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.Hp),
                currentValue: unit.getCurrentHp(),
                minValue: 1,
                maxValue: unit.getMaxHp(),
                callback: v => {
                    unit.setCurrentHp(v);
                    unit.flushDataToView();
                    onMutated();
                },
            });
            return;
        case UnitInfoRowType.Fuel:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.Fuel),
                currentValue: unit.getCurrentFuel(),
                minValue: 0,
                maxValue: unit.getMaxFuel(),
                callback: v => {
                    unit.setCurrentFuel(v);
                    unit.flushDataToView();
                    onMutated();
                },
            });
            return;
        case UnitInfoRowType.Promotion:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.Promotion),
                currentValue: unit.getCurrentPromotion(),
                minValue: 0,
                maxValue: unit.getMaxPromotion(),
                callback: v => {
                    unit.setCurrentPromotion(v);
                    unit.flushDataToView();
                    onMutated();
                },
            });
            return;
        case UnitInfoRowType.PrimaryWeaponAmmo:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.PrimaryWeaponAmmo),
                currentValue: unit.getPrimaryWeaponCurrentAmmo() ?? 0,
                minValue: 0,
                maxValue: unit.getPrimaryWeaponMaxAmmo() ?? 0,
                callback: v => {
                    unit.setAndValidatePrimaryWeaponCurrentAmmo(v);
                    unit.flushDataToView();
                    onMutated();
                },
            });
            return;
        case UnitInfoRowType.BuildMaterial:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.BuildMaterial),
                currentValue: unit.getCurrentBuildMaterial() ?? 0,
                minValue: 0,
                maxValue: unit.getMaxBuildMaterial() ?? 0,
                callback: v => {
                    unit.setCurrentBuildMaterial(v);
                    unit.flushDataToView();
                    onMutated();
                },
            });
            return;
        case UnitInfoRowType.ProduceMaterial:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.ProductionMaterial),
                currentValue: unit.getCurrentProduceMaterial() ?? 0,
                minValue: 0,
                maxValue: unit.getMaxProduceMaterial() ?? 0,
                callback: v => {
                    unit.setAndValidateCurrentProduceMaterial(v);
                    unit.flushDataToView();
                    onMutated();
                },
            });
            return;
        case UnitInfoRowType.FlareAmmo:
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.FlareAmmo),
                currentValue: unit.getFlareCurrentAmmo() ?? 0,
                minValue: 0,
                maxValue: unit.getFlareMaxAmmo() ?? 0,
                callback: v => {
                    unit.setFlareCurrentAmmo(v);
                    unit.flushDataToView();
                    onMutated();
                },
            });
            return;
        case UnitInfoRowType.IsDiving:
            UiBridges_AppUiBridge.showConfirm({
                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0114),
                callback: () => {
                    unit.setIsDiving(!unit.getIsDiving());
                    unit.flushDataToView();
                    onMutated();
                },
            });
            return;
        case UnitInfoRowType.IsCoOnboard:
            UiBridges_AppUiBridge.showConfirm({
                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0243),
                callback: () => {
                    unit.setIsCoOnboard(!unit.getIsCoOnboard());
                    unit.flushDataToView();
                    war.getTileMap().getView()?.updateCoZone();
                    onMutated();
                },
            });
            return;
        case UnitInfoRowType.LoadUnit: {
            if (!war.getIsRunning() || war.getIsExecutingAction()) {
                UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0273));
                return;
            }
            const maxLoad = unit.getMaxLoadUnitsCount();
            if (!maxLoad) {
                return;
            }
            if (unit.getLoadedUnitsCount() >= maxLoad) {
                UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0274));
                return;
            }
            const playerIndex = unit.getPlayerIndex();
            void openPanelOrLegacyUnsafe("CommonChooseSingleUnitTypePanel", {
                getTitleText: () => Lang_Utils.getText(Lang_TextType.TextType.B0098),
                playerIndex,
                skinId: unit.getSkinId(),
                overridingSkinId: ForceSkins_Utils.getRawOverridingSkinId(war, playerIndex),
                unitTypeArray: gcData.getUnitTypesByCategory(Helpers_Misc.getExisted(unit.getLoadUnitCategoryId())) ?? [],
                currentUnitType: null,
                gameConfig: gcData,
                callback: (unitType: number) => {
                    if (!war.getIsRunning() || war.getIsExecutingAction()) {
                        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0273));
                        return;
                    }
                    const unitMap = war.getUnitMap();
                    const unitId = unitMap.getNextUnitId();
                    const newUnit = new Units_Unit.Unit(true);
                    const unitData = Units_Utils_Serialization.createDefault({
                        gridIndex: unit.getGridIndex().getXY(),
                        unitTypeId: unitType,
                        playerIndex,
                        unitId,
                        gcData,
                    });
                    unitData.setLoaderUnitId(unit.getUnitId());
                    newUnit.init(unitData, gcData);
                    newUnit.startRunning(war);
                    newUnit.flushDataToView();
                    unitMap.setUnitLoaded(newUnit);
                    unitMap.setNextUnitId(unitId + 1);
                    unit.flushDataToView();
                    const planner = war.getActionPlanner();
                    if (planner) {
                        ActionPlanners_States_Idle.Idle.getInstance().apply(planner);
                    }
                    Notifications_Dispatcher.dispatch("BwUnitChanged", { gridIndex: unit.getGridIndex() });
                    onMutated();
                },
            });
            return;
        }
        case UnitInfoRowType.Tag:
            void openPanelOrLegacyUnsafe("CommonChooseUnitTagPanel", {
                currentTagIdList: unit.getTagIdArray(true),
                war,
                callback: (tagIdArray: number[]) => {
                    unit.setGroupedTagId(Units_Utils_Common.getEncodedTagId(tagIdArray));
                    UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.OperationSucceeded));
                    onMutated();
                },
            });
            return;
        case UnitInfoRowType.AiMode: {
            const aiMode = unit.getAiMode();
            if (aiMode === Units_Constants.AiModeId.NoMove) {
                unit.setAiMode(Units_Constants.AiModeId.Normal);
            } else if (aiMode === Units_Constants.AiModeId.Normal) {
                unit.setAiMode(Units_Constants.AiModeId.WaitUntilCanAttack);
            } else {
                unit.setAiMode(Units_Constants.AiModeId.NoMove);
            }
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.B0724));
            onMutated();
            return;
        }
        case UnitInfoRowType.AiWeightedDestination: {
            const dest = unit.getAiWeightedDestination();
            const mapSize = war.getTileMap().getMapSize();
            UiBridges_AppUiBridge.inputNullableInteger({
                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B1071),
                minValue: 0,
                maxValue: mapSize.getWidth() - 1,
                currentValue: dest?.gridIndex.getX() ?? 0,
                callback: newX => {
                    if (newX == null) {
                        unit.setAiWeightedDestinationWithProto(null);
                        onMutated();
                        return;
                    }
                    UiBridges_AppUiBridge.inputNullableInteger({
                        getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B1072),
                        minValue: 0,
                        maxValue: mapSize.getHeight() - 1,
                        currentValue: dest?.gridIndex.getY() ?? 0,
                        callback: newY => {
                            if (newY == null) {
                                unit.setAiWeightedDestinationWithProto(null);
                                onMutated();
                                return;
                            }
                            UiBridges_AppUiBridge.inputInteger({
                                getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B1094),
                                currentValue: dest?.weight ?? 0,
                                minValue: -99999999,
                                maxValue: 99999999,
                                getHelpText: () => Lang_Utils.getText(Lang_TextType.TextType.A0432),
                                callback: weight => {
                                    unit.setAiWeightedDestinationWithProto(
                                        WeightedGridIndex.fromJson({
                                            gridIndex: { x: newX, y: newY },
                                            weight,
                                        }),
                                    );
                                    onMutated();
                                },
                            });
                        },
                    });
                },
            });
            return;
        }
        case UnitInfoRowType.ForbiddenLocations:
            void openPanelOrLegacyUnsafe("MeChooseLocationPanel", {
                needChangeLocationVisibility: false,
                currentGroupedLocationIds: unit.getForbiddenGroupedLocationIdArray().concat(),
                war,
                getTitleText: () => Lang_Utils.getText(Lang_TextType.TextType.NoEntryLocations),
                callback: (locationIdArray: number[]) => {
                    unit.setForbiddenGroupedLocationIdArray(Locations_Utils.encode(locationIdArray));
                    onMutated();
                },
            });
            return;
    }
}
