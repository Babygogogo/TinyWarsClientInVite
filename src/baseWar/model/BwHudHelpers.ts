import {
    ActionPlanners_Constants,
    AuxiliaryTypes_DamageCalculatorPlayerData,
    CoSkills_Constants,
    DamageCalculators_Utils,
    Destructions_Utils,
    Helpers_Misc,
    Lang_Constants,
    Lang_Utils,
    Notifications_Dispatcher,
    SinglePlayerWars_War,
    Tiles_Constants_Common,
    Units_Constants,
    Units_Unit,
    Visibilities_Utils,
    type AuxiliaryTypes_GridIndex,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
} from "../../internal.ts";
import type { TaskObjective } from "../../proto/schema/CommonProto/TaskObjectives/TaskObjective.ts";
import type { SerialUnit } from "../../proto/schema/CommonProto/WarSerialization/SerialUnit.ts";

export interface UnitCombatBonuses {
    readonly totalAttackBonus  : number;
    readonly totalDefenseBonus : number;
}

export interface DamagePreviewResult {
    readonly attackDamage  : number | null;
    readonly counterDamage : number | null;
    readonly attackerHp    : number;
    readonly targetHp      : number;
    readonly isTargetUnit  : boolean;
}

export interface DamageCalculatorData {
    readonly gameConfig   : GameConfigs_GameConfig.GameConfig;
    readonly weatherType  : number;
    readonly attackerData : AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData;
    readonly defenderData : AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData;
}

export interface VisibleTaskObjectiveItem {
    readonly taskObjective   : TaskObjective;
    readonly objectiveId     : number;
    readonly isMain          : boolean;
    readonly currentProgress : number;
    readonly maxProgress     : number | null;
    readonly isCompleted     : boolean;
}

const _EMPTY_STRING_ARRAY: readonly string[] = Object.freeze([]);

export function extractPersistentTextLines(
    war: BaseWar_Model_War.War | null | undefined,
): readonly string[] {
    if (!war?.getIsRunning()) {
        return _EMPTY_STRING_ARRAY;
    }

    const warEventManager = war.getWarEventManager();
    const textArray       : string[] = [];
    for (const actionId of warEventManager.getOpaIdArray()) {
        const action = warEventManager.getWarEventAction(actionId).getWeaPersistentShowText();
        if (action) {
            textArray.push(warEventManager.handleEscapeText(
                Lang_Utils.getLanguageText({ textArray : action.getTextArray() }) ?? Lang_Constants.UndefinedError,
            ));
        }
    }
    return textArray.length === 0 ? _EMPTY_STRING_ARRAY : Object.freeze(textArray);
}

export function getVisibleUnitsOnGrid(
    war       : BaseWar_Model_War.War,
    gridIndex : AuxiliaryTypes_GridIndex.GridIndex,
): Units_Unit.Unit[] {
    const unitList    : Units_Unit.Unit[] = [];
    const unitMap     = war.getUnitMap();
    const unitOnMap   = unitMap.getUnitOnMap(gridIndex);
    const teamIndexes = war.getPlayerManager().getWatcherTeamIndexesForSelf();

    if ((unitOnMap)
        && (Visibilities_Utils.checkIsUnitOnMapVisibleToTeams({
            war                 : war,
            gridIndex           : gridIndex,
            unitType            : unitOnMap.getUnitTypeId(),
            isDiving            : unitOnMap.getIsDiving(),
            isInvisible         : unitOnMap.checkIsInvisible(gridIndex),
            unitPlayerIndex     : unitOnMap.getPlayerIndex(),
            observerTeamIndexes : teamIndexes,
        }))
    ) {
        unitList.push(unitOnMap);

        for (const loadedUnit of unitMap.getUnitsLoadedByLoader(unitOnMap, true)) {
            unitList.push(loadedUnit);
        }
    }

    return unitList;
}

export function getObserverTeamIndexSetForUnitBonus(war: BaseWar_Model_War.War): Set<number> | null {
    if (war instanceof SinglePlayerWars_War.War) {
        const set          = new Set<number>();
        const playerInTurn = war.getPlayerInTurn();
        if (playerInTurn.getUserId() != null) {
            set.add(playerInTurn.getTeamIndex());
        }

        return set;
    }

    return null;
}

export function calculateUnitCombatBonuses(unit: Units_Unit.Unit): UnitCombatBonuses {
    const war                  = unit.getWar();
    const unitPlayerIndex      = unit.getPlayerIndex();
    const tileMap              = war.getTileMap();
    const gridIndex            = unit.getGridIndex();
    const playerRule           = war.getCommonSettingManager().getPlayerRule(unitPlayerIndex);
    const observerTeamIndexSet = getObserverTeamIndexSetForUnitBonus(war);

    const attackBonusFromCommonSettings = playerRule.getAttackPowerModifier();
    const attackBonusFromGlobalTiles    = tileMap.getTotalGlobalAttackBonus(unitPlayerIndex, observerTeamIndexSet, false);
    const attackBonusFromPromotion      = unit.getPromotionAttackBonus();
    const attackBonusFromOpa            = war.getWarEventManager().getOpaAttackPowerModifier(unit, gridIndex);
    const attackBonusFromWeather        = unit.getAttackModifierByWeather(gridIndex, observerTeamIndexSet, false);
    const attackBonusFromCo             = unit.getAttackModifierByCo({
        selfGridIndex            : gridIndex,
        isCounter                : false,
        observerTeamIndexSet     : observerTeamIndexSet,
        useDamagePreviewSettings : false,
    });
    const totalAttackBonus              = Math.floor(
        attackBonusFromCommonSettings
        + attackBonusFromGlobalTiles
        + attackBonusFromPromotion
        + attackBonusFromOpa
        + attackBonusFromWeather
        + attackBonusFromCo,
    );

    const defenseBonusFromTile        = tileMap.getTile(gridIndex).getDefenseAmountForUnit(unit, observerTeamIndexSet, false);
    const defenseBonusFromPromotion   = unit.getPromotionDefenseBonus();
    const defenseBonusFromRule        = playerRule.getDefenseModifier();
    const defenseBonusFromOpa         = war.getWarEventManager().getOpaDefenseModifier(unit, gridIndex);
    const defenseBonusFromGlobalTiles = tileMap.getTotalGlobalDefenseBonus(unitPlayerIndex, observerTeamIndexSet, false);
    const defenseBonusFromCo          = unit.getDefenseModifierByCo({
        selfGridIndex            : gridIndex,
        attackerUnitTypeId       : null,
        observerTeamIndexSet     : observerTeamIndexSet,
        useDamagePreviewSettings : false,
    });
    const totalDefenseBonus           = Math.floor(
        defenseBonusFromTile
        + defenseBonusFromPromotion
        + defenseBonusFromRule
        + defenseBonusFromOpa
        + defenseBonusFromGlobalTiles
        + defenseBonusFromCo,
    );

    return Object.freeze({
        totalAttackBonus  : totalAttackBonus,
        totalDefenseBonus : totalDefenseBonus,
    });
}

export function calculateDamagePreview(
    war             : BaseWar_Model_War.War,
    cursorGridIndex : AuxiliaryTypes_GridIndex.GridIndex,
): DamagePreviewResult | null {
    const actionPlanner = war.getActionPlanner();
    if (actionPlanner == null) {
        return null;
    }

    const stateId = actionPlanner.getStateId();
    if ((stateId !== ActionPlanners_Constants.StateId.ChoosingUnitMovePath)
        && (stateId !== ActionPlanners_Constants.StateId.ChoosingUnitAttackTarget)
    ) {
        return null;
    }

    const attackerUnit = actionPlanner.getFocusUnit();
    if (attackerUnit == null) {
        return null;
    }

    const rawMovePath = actionPlanner.getMovePath();
    if (rawMovePath.length <= 0) {
        return null;
    }

    const movePath = rawMovePath.map(v => v.getGridIndex());
    if (!attackerUnit.checkCanAttackTargetAfterMovePath(movePath, cursorGridIndex)) {
        return null;
    }

    const unitMap           = war.getUnitMap();
    const pathLength        = rawMovePath.length;
    const destinationNode   = rawMovePath[pathLength - 1];
    const destination       = destinationNode.getGridIndex();
    const unitOnDestination = pathLength > 1 ? unitMap.getUnitOnMap(destination) : null;
    if (unitOnDestination != null) {
        unitMap.deleteUnitOnMap(destination, false);
    }

    const attackerUnitId       = attackerUnit.getUnitId();
    const observerTeamIndexSet = war instanceof SinglePlayerWars_War.War
        ? war.getPlayerManager().getTeamIndexSet([attackerUnit.getPlayerIndex()])
        : null;
    let battleInfo : ReturnType<typeof DamageCalculators_Utils.getEstimatedBattleInfo>;
    try {
        battleInfo = DamageCalculators_Utils.getEstimatedBattleInfo({
            war                      : war,
            movePath1                : movePath,
            launchUnitId1            : attackerUnit.getLoaderUnitId() == null ? null : attackerUnitId,
            gridIndex2               : cursorGridIndex,
            observerTeamIndexSet     : observerTeamIndexSet,
            useDamagePreviewSettings : true,
            fuelConsumption          : destinationNode.getTotalMoveCost(),
            isAttackUnit             : unitMap.getVisibleUnitOnMap(cursorGridIndex) != null,
        });
    } finally {
        if (unitOnDestination != null) {
            unitMap.setUnitOnMap(unitOnDestination);
        }
    }

    const targetUnit = unitMap.getUnitOnMap(cursorGridIndex);
    const target     = targetUnit || war.getTileMap().getTile(cursorGridIndex);
    const {
        attackDamage,
        counterDamage,
    } = DamageCalculators_Utils.getAttackAndCounterDamage({
        battleDamageInfoArray : battleInfo.damageInfoArray,
        attackerUnitId        : attackerUnitId,
        targetGridIndex       : cursorGridIndex,
        unitMap               : unitMap,
    });

    return Object.freeze({
        attackDamage  : attackDamage ?? null,
        counterDamage : counterDamage ?? null,
        attackerHp    : attackerUnit.getCurrentHp(),
        targetHp      : target.getCurrentHp(),
        isTargetUnit  : targetUnit != null,
    });
}

export function buildDamageCalculatorData(
    war               : BaseWar_Model_War.War,
    defenderGridIndex : AuxiliaryTypes_GridIndex.GridIndex,
): DamageCalculatorData | null {
    const actionPlanner = war.getActionPlanner();
    if (actionPlanner == null) {
        return null;
    }

    const defenderUnit = war.getUnitMap().getUnitOnMap(defenderGridIndex);
    if (defenderUnit == null) {
        return null;
    }

    const attackerUnit = actionPlanner.getFocusUnit();
    if (attackerUnit == null) {
        return null;
    }

    const movePathDestination = actionPlanner.getMovePathDestination();
    if (movePathDestination == null) {
        return null;
    }

    const tileMap               = war.getTileMap();
    const commonSettingsManager = war.getCommonSettingManager();
    const gameConfig            = war.getGcData();
    const allTiles              = tileMap.getAllTiles();
    const allCities             = allTiles.filter(v => v.getTileTypeId() === Tiles_Constants_Common.TileTypeId.City);
    const allCommandTowers      = allTiles.filter(v => v.getTileTypeId() === Tiles_Constants_Common.TileTypeId.CommandTower);
    const attackerPlayer        = attackerUnit.getPlayer();
    const attackerGridIndex     = movePathDestination.getGridIndex();
    const attackerPlayerIndex   = attackerUnit.getPlayerIndex();
    const attackerArmorType     = attackerUnit.getArmorType();
    const attackerTile          = tileMap.getTile(attackerGridIndex);
    const defenderArmorType     = defenderUnit.getArmorType();
    const defenderPlayer        = defenderUnit.getPlayer();
    const defenderPlayerIndex   = defenderUnit.getPlayerIndex();
    const defenderTile          = tileMap.getTile(defenderGridIndex);
    const hasFog                = war.getFogMap().checkHasFogCurrently();
    const watcherTeamIndexes    = war.getPlayerManager().getWatcherTeamIndexesForSelf();
    const canSeeHiddenInfo1     = (!hasFog) || (watcherTeamIndexes.has(attackerPlayer.getTeamIndex()));
    const canSeeHiddenInfo2     = (!hasFog) || (watcherTeamIndexes.has(defenderPlayer.getTeamIndex()));
    const coSkillType1          = attackerPlayer.getCoUsingSkillType();
    const coSkillType2          = defenderPlayer.getCoUsingSkillType();
    const getIsAffectedByCo1    = Helpers_Misc.createLazyFunc((): boolean => {
        if ((attackerUnit.getIsCoOnboard()) || (!gameConfig.getCoBasicCfg(attackerPlayer.getCoId())?.getMaxBoardCount())) {
            return true;
        }

        const distance = attackerGridIndex.getMinDistance(attackerPlayer.getCoGridIndexListOnMap());
        return (distance != null) && (distance <= attackerPlayer.getCoZoneRadius());
    });
    const getIsAffectedByCo2    = Helpers_Misc.createLazyFunc((): boolean => {
        if ((defenderUnit.getIsCoOnboard()) || (!gameConfig.getCoBasicCfg(defenderPlayer.getCoId())?.getMaxBoardCount())) {
            return true;
        }

        const distance = defenderGridIndex.getMinDistance(defenderPlayer.getCoGridIndexListOnMap());
        return (distance != null) && (distance <= defenderPlayer.getCoZoneRadius());
    });

    const warEventManager   = war.getWarEventManager();
    const attackerRule      = commonSettingsManager.getPlayerRule(attackerPlayerIndex);
    const defenderRule      = commonSettingsManager.getPlayerRule(defenderPlayerIndex);
    const attackerUpperLuck = attackerRule.getLuckUpperLimit() + warEventManager.getOpaLuckUpperLimitModifier(attackerUnit, attackerGridIndex);
    const attackerLowerLuck = attackerRule.getLuckLowerLimit() + warEventManager.getOpaLuckLowerLimitModifier(attackerUnit, attackerGridIndex);
    const defenderUpperLuck = defenderRule.getLuckUpperLimit() + warEventManager.getOpaLuckUpperLimitModifier(defenderUnit, defenderGridIndex);
    const defenderLowerLuck = defenderRule.getLuckLowerLimit() + warEventManager.getOpaLuckLowerLimitModifier(defenderUnit, defenderGridIndex);

    return Object.freeze({
        gameConfig   : gameConfig,
        weatherType  : Helpers_Misc.getExisted(war.getWeatherManager().getCurrentWeatherType()),
        attackerData : new AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData({
            coId        : attackerPlayer.getCoId(),
            coSkillType : attackerPlayer.checkCoIsUsingActiveSkill()
                ? coSkillType1
                : (getIsAffectedByCo1() ? CoSkills_Constants.SkillTypeId.Passive : null),
            unitType       : attackerUnit.getUnitTypeId(),
            unitHp         : attackerUnit.getCurrentHp(),
            unitWeaponType : (attackerUnit.getPrimaryWeaponBaseDamage(defenderArmorType) != null)
                ? Units_Constants.WeaponTypeId.Primary
                : (attackerUnit.getSecondaryWeaponBaseDamage(defenderArmorType) != null
                    ? Units_Constants.WeaponTypeId.Secondary
                    : null),
            unitPromotion          : attackerUnit.getCurrentPromotion(),
            tileType               : attackerTile.getTileTypeId(),
            tileCustomBuildingData : attackerTile.getCustomBuildingData(),
            towersCount            : allCommandTowers.filter(v => v.getPlayerIndex() === attackerPlayerIndex).length,
            offenseBonus           : attackerRule.getAttackPowerModifier() + warEventManager.getOpaAttackPowerModifier(attackerUnit, attackerGridIndex),
            defenseBonus           : attackerRule.getDefenseModifier() + warEventManager.getOpaDefenseModifier(attackerUnit, attackerGridIndex),
            upperLuck              : Math.max(attackerUpperLuck, attackerLowerLuck),
            lowerLuck              : Math.min(attackerUpperLuck, attackerLowerLuck),
            hasPrimaryAmmo         : !!attackerUnit.getPrimaryWeaponCurrentAmmo(),
            coOnboard              : attackerUnit.getIsCoOnboard(),
            fund                   : canSeeHiddenInfo1 ? attackerPlayer.getFund() : 0,
            citiesCount            : canSeeHiddenInfo1 ? allCities.filter(v => v.getPlayerIndex() === attackerPlayerIndex).length : 0,
        }),
        defenderData : new AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData({
            coId        : defenderPlayer.getCoId(),
            coSkillType : defenderPlayer.checkCoIsUsingActiveSkill()
                ? coSkillType2
                : (getIsAffectedByCo2() ? CoSkills_Constants.SkillTypeId.Passive : null),
            unitType       : defenderUnit.getUnitTypeId(),
            unitHp         : defenderUnit.getCurrentHp(),
            unitWeaponType : (defenderUnit.getPrimaryWeaponBaseDamage(attackerArmorType) != null)
                ? Units_Constants.WeaponTypeId.Primary
                : (defenderUnit.getSecondaryWeaponBaseDamage(attackerArmorType) != null
                    ? Units_Constants.WeaponTypeId.Secondary
                    : null),
            unitPromotion          : defenderUnit.getCurrentPromotion(),
            tileType               : defenderTile.getTileTypeId(),
            tileCustomBuildingData : defenderTile.getCustomBuildingData(),
            towersCount            : allCommandTowers.filter(v => v.getPlayerIndex() === defenderPlayerIndex).length,
            offenseBonus           : defenderRule.getAttackPowerModifier() + warEventManager.getOpaAttackPowerModifier(defenderUnit, defenderGridIndex),
            defenseBonus           : defenderRule.getDefenseModifier() + warEventManager.getOpaDefenseModifier(defenderUnit, defenderGridIndex),
            upperLuck              : Math.max(defenderUpperLuck, defenderLowerLuck),
            lowerLuck              : Math.min(defenderUpperLuck, defenderLowerLuck),
            hasPrimaryAmmo         : !!defenderUnit.getPrimaryWeaponCurrentAmmo(),
            coOnboard              : defenderUnit.getIsCoOnboard(),
            fund                   : canSeeHiddenInfo2 ? defenderPlayer.getFund() : 0,
            citiesCount            : canSeeHiddenInfo2 ? allCities.filter(v => v.getPlayerIndex() === defenderPlayerIndex).length : 0,
        }),
    });
}

export function getVisibleTaskObjectives(
    war    : BaseWar_Model_War.War,
    isMain : boolean,
): VisibleTaskObjectiveItem[] {
    const allTaskObjectiveArray = war.getInstanceWarRule().getTaskObjectiveFullData()?.getTaskObjectiveArray() ?? [];
    const stateArray            = war.getTaskObjectiveManager().getStateArray();
    const result                : VisibleTaskObjectiveItem[] = [];

    for (const taskObjective of allTaskObjectiveArray) {
        const objectiveIsMain = !!taskObjective.getIsMain();
        if (objectiveIsMain !== isMain) {
            continue;
        }

        const objectiveId = taskObjective.getObjectiveId();
        const state       = stateArray.find(v => v.getObjectiveId() === objectiveId);
        if (state?.getIsHidden()) {
            continue;
        }

        const currentProgress = state?.getCurrentProgress() ?? 0;
        const maxProgress     = taskObjective.getMaxProgress() ?? null;
        result.push(Object.freeze({
            taskObjective   : taskObjective,
            objectiveId     : objectiveId,
            isMain          : objectiveIsMain,
            currentProgress : currentProgress,
            maxProgress     : maxProgress,
            isCompleted     : (maxProgress != null) && (currentProgress >= maxProgress),
        }));
    }

    return result;
}

export function cheatAddUnitOnMap(
    war       : BaseWar_Model_War.War,
    gridIndex : AuxiliaryTypes_GridIndex.GridIndex,
    unitData  : SerialUnit,
): Units_Unit.Unit {
    const unitMap = war.getUnitMap();
    if (unitMap.getUnitOnMap(gridIndex)) {
        Destructions_Utils.destroyUnitOnMap(war, gridIndex, false);
    }

    const unitId   = unitMap.getNextUnitId();
    const needView = typeof war.getView === "function" ? war.getView() != null : true;
    const unit     = new Units_Unit.Unit(needView);
    unitData.setUnitId(unitId);
    unitData.setGridIndex(gridIndex.toProto());
    unit.init(unitData, war.getGcData());
    unit.startRunning(war);
    unit.flushDataToView();
    unitMap.setUnitOnMap(unit);
    unitMap.setNextUnitId(unitId + 1);
    war.updateTilesAndUnitsOnVisibilityChanged(false);
    Notifications_Dispatcher.dispatch("BwUnitChanged", { gridIndex : gridIndex });

    return unit;
}
