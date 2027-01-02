import {
    AuxiliaryTypes_DamageCalculatorPlayerData,
    CoSkills_Constants,
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions,
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_DefensePercentOffsets,
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_ImmuneToWeathers,
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_LuckRangeOffsets,
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_OffensePercentOffsets,
    Cos_Constants,
    DamageCalculators_Utils,
    Helpers_Misc,
    PlayerRules_Constants,
    TileBases_Utils,
    Tiles_Constants_Common,
    Tiles_Utils_Common,
    Units_Constants,
    Units_Utils_Common,
    type AuxiliaryTypes_AuxiliaryTypes,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
    type Units_Unit,
} from "../../../internal.ts";
import type { TileCustomBuildingData } from "../../../proto/schema/CommonProto/WarSerialization/TileCustomBuildingData.ts";

export interface DamageCalculatorData {
    gameConfig: GameConfigs_GameConfig.GameConfig;
    weatherType: number;
    attackerData: AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData;
    defenderData: AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData;
}

export interface DamageInfo {
    damage: number;
    times: number;
    possibility: number;
}

export interface DamageRange {
    minDamage: number;
    maxDamage: number;
}

export interface CounterDamageSummary {
    readonly normalizedHp: number;
    readonly possibility: number;
    readonly range: DamageRange | null;
}

export interface DamageCalculatorResult {
    readonly attackMin: number | null;
    readonly attackMax: number | null;
    readonly attackInfoArray: readonly DamageInfo[];
    readonly counterSummaries: readonly CounterDamageSummary[];
}

let _savedData: DamageCalculatorData | null = null;

export function saveCalculatorState(data: DamageCalculatorData): void {
    _savedData = cloneCalculatorData(data);
}

export function loadSavedCalculatorState(): DamageCalculatorData | null {
    return _savedData == null ? null : cloneCalculatorData(_savedData);
}

export function resetSavedCalculatorStateForTest(): void {
    _savedData = null;
}

export function cloneCalculatorData(data: DamageCalculatorData): DamageCalculatorData {
    return {
        gameConfig: data.gameConfig,
        weatherType: data.weatherType,
        attackerData: data.attackerData.clone(),
        defenderData: data.defenderData.clone(),
    };
}

export function createDefaultPlayerData(
    gameConfig: GameConfigs_GameConfig.GameConfig,
): AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData {
    const unitType = gameConfig.getFirstUnitType();
    return new AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData({
        coId: Cos_Constants.CoId.Empty,
        coSkillType: null,
        unitType,
        unitHp: Units_Constants.Hp.MaxHp,
        unitWeaponType: Units_Constants.WeaponTypeId.Primary,
        unitPromotion: 0,
        tileType: Helpers_Misc.getExisted(
            gameConfig.getTileType(TileBases_Utils.getDefaultTileBaseType(), Tiles_Constants_Common.ObjectTypeId.Empty),
        ),
        tileCustomBuildingData: null,
        towersCount: 0,
        offenseBonus: 0,
        defenseBonus: 0,
        upperLuck: gameConfig.getSystemCfg().getDefaultLuckUpperLimit(),
        lowerLuck: PlayerRules_Constants.Luck.DefaultLowerLimit,
        coOnboard: false,
        hasPrimaryAmmo: Boolean(gameConfig.getUnitTemplateCfg(unitType)?.getPrimaryWeaponMaxAmmo()),
        fund: 0,
        citiesCount: 0,
    });
}

export function createDefaultCalculatorData(
    gameConfig: GameConfigs_GameConfig.GameConfig,
    weatherType?: number,
): DamageCalculatorData {
    return {
        gameConfig,
        weatherType: weatherType ?? gameConfig.getDefaultWeatherType(),
        attackerData: createDefaultPlayerData(gameConfig),
        defenderData: createDefaultPlayerData(gameConfig),
    };
}

export function createPlayerDataForUnit(
    unit: Units_Unit.Unit,
): AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData {
    const playerIndex = unit.getPlayerIndex();
    const player = unit.getPlayer();
    const gridIndex = unit.getGridIndex();
    const war: BaseWar_Model_War.War = unit.getWar();
    const tileMap = war.getTileMap();
    const gameConfig = war.getGcData();
    const commonSettingsManager = war.getCommonSettingManager();
    const hasFog = war.getFogMap().checkHasFogCurrently();
    const tile = tileMap.getTile(gridIndex);
    const allTiles = tileMap.getAllTiles();
    const allCities = allTiles.filter(v => v.getTileTypeId() === Tiles_Constants_Common.TileTypeId.City);
    const allCommandTowers = allTiles.filter(v => v.getTileTypeId() === Tiles_Constants_Common.TileTypeId.CommandTower);
    const watcherTeamIndexes = war.getPlayerManager().getWatcherTeamIndexesForSelf();
    const canSeeHiddenInfo = (!hasFog) || watcherTeamIndexes.has(player.getTeamIndex());
    const playerRule = commonSettingsManager.getPlayerRule(playerIndex);
    const isAffectedByCo = (): boolean => {
        if (unit.getIsCoOnboard() || !gameConfig.getCoBasicCfg(player.getCoId())?.getMaxBoardCount()) {
            return true;
        }
        const distance = gridIndex.getMinDistance(player.getCoGridIndexListOnMap());
        return (distance != null) && (distance <= player.getCoZoneRadius());
    };

    return new AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData({
        coId: player.getCoId(),
        coSkillType: player.checkCoIsUsingActiveSkill()
            ? player.getCoUsingSkillType()
            : (isAffectedByCo() ? CoSkills_Constants.SkillTypeId.Passive : null),
        unitType: unit.getUnitTypeId(),
        unitHp: unit.getCurrentHp(),
        unitWeaponType: null,
        unitPromotion: unit.getCurrentPromotion(),
        tileType: tile.getTileTypeId(),
        tileCustomBuildingData: tile.getCustomBuildingData(),
        towersCount: allCommandTowers.filter(v => v.getPlayerIndex() === playerIndex).length,
        offenseBonus: playerRule.getAttackPowerModifier(),
        defenseBonus: playerRule.getDefenseModifier(),
        upperLuck: playerRule.getLuckUpperLimit(),
        lowerLuck: playerRule.getLuckLowerLimit(),
        hasPrimaryAmmo: Boolean(unit.getPrimaryWeaponCurrentAmmo()),
        coOnboard: unit.getIsCoOnboard(),
        fund: canSeeHiddenInfo ? player.getFund() : 0,
        citiesCount: canSeeHiddenInfo ? allCities.filter(v => v.getPlayerIndex() === playerIndex).length : 0,
    });
}

function _reviseSingleWeaponType(
    gameConfig: GameConfigs_GameConfig.GameConfig,
    playerData1: AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData,
    playerData2: AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData,
): void {
    const armorType2 = Helpers_Misc.getExisted(gameConfig.getUnitTemplateCfg(playerData2.unitType)?.getArmorTypeId());
    const damageCfg = (gameConfig.getDamageChartCfgs(playerData1.unitType) ?? {})[armorType2];
    if ((damageCfg[Units_Constants.WeaponTypeId.Primary].getDamage() != null) && playerData1.hasPrimaryAmmo) {
        playerData1.unitWeaponType = Units_Constants.WeaponTypeId.Primary;
    } else if (damageCfg[Units_Constants.WeaponTypeId.Secondary].getDamage() != null) {
        playerData1.unitWeaponType = Units_Constants.WeaponTypeId.Secondary;
    } else {
        playerData1.unitWeaponType = null;
    }
}

export function reviseWeaponType(data: DamageCalculatorData): DamageCalculatorData {
    const next = cloneCalculatorData(data);
    _reviseSingleWeaponType(next.gameConfig, next.attackerData, next.defenderData);
    _reviseSingleWeaponType(next.gameConfig, next.defenderData, next.attackerData);
    return next;
}

export function getNextCoSkillType(
    gameConfig: GameConfigs_GameConfig.GameConfig,
    coId: number,
    skillType: AuxiliaryTypes_AuxiliaryTypes.Undefinable<CoSkills_Constants.SkillTypeId>,
): CoSkills_Constants.SkillTypeId | null {
    if (coId === Cos_Constants.CoId.Empty) {
        return null;
    }
    const cfg = gameConfig.getCoBasicCfg(coId);
    if (skillType == null) {
        return CoSkills_Constants.SkillTypeId.Passive;
    }
    if (skillType === CoSkills_Constants.SkillTypeId.Passive) {
        return cfg?.getPowerSkillIds()?.length
            ? CoSkills_Constants.SkillTypeId.Power
            : getNextCoSkillType(gameConfig, coId, CoSkills_Constants.SkillTypeId.Power);
    }
    if (skillType === CoSkills_Constants.SkillTypeId.Power) {
        return cfg?.getSuperPowerSkillIds()?.length
            ? CoSkills_Constants.SkillTypeId.SuperPower
            : getNextCoSkillType(gameConfig, coId, CoSkills_Constants.SkillTypeId.SuperPower);
    }
    return null;
}

export function getNextUnitWeaponType(
    gameConfig: GameConfigs_GameConfig.GameConfig,
    unitType: number,
    weaponType: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Units_Constants.WeaponTypeId>,
): Units_Constants.WeaponTypeId | null {
    const cfg = gameConfig.getUnitTemplateCfg(unitType);
    if (weaponType == null) {
        return cfg?.getPrimaryWeaponMaxAmmo() != null
            ? Units_Constants.WeaponTypeId.Primary
            : getNextUnitWeaponType(gameConfig, unitType, Units_Constants.WeaponTypeId.Primary);
    }
    if (weaponType === Units_Constants.WeaponTypeId.Primary) {
        return gameConfig.checkHasSecondaryWeapon(unitType)
            ? Units_Constants.WeaponTypeId.Secondary
            : getNextUnitWeaponType(gameConfig, unitType, Units_Constants.WeaponTypeId.Secondary);
    }
    return null;
}

function _getCfgDamage({
    gameConfig,
    attackerUnitType,
    defenderUnitType,
    weaponType,
}: {
    gameConfig: GameConfigs_GameConfig.GameConfig;
    attackerUnitType: number;
    defenderUnitType: number;
    weaponType: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Units_Constants.WeaponTypeId>;
}): AuxiliaryTypes_AuxiliaryTypes.Undefinable<number> {
    if (weaponType == null) {
        return null;
    }
    const armorType = Helpers_Misc.getExisted(gameConfig.getUnitTemplateCfg(defenderUnitType)?.getArmorTypeId());
    return Helpers_Misc.getExisted(gameConfig.getDamageChartCfgs(attackerUnitType))[armorType][weaponType].getDamage();
}

function _getCoSkillIdArray(
    gameConfig: GameConfigs_GameConfig.GameConfig,
    coId: number,
    skillType: AuxiliaryTypes_AuxiliaryTypes.Undefinable<CoSkills_Constants.SkillTypeId>,
): number[] {
    if (skillType == null) {
        return [];
    }
    const cfg = gameConfig.getCoBasicCfg(coId);
    if (skillType === CoSkills_Constants.SkillTypeId.Passive) {
        return cfg?.getPassiveSkillIds() ?? [];
    }
    if (skillType === CoSkills_Constants.SkillTypeId.Power) {
        return cfg?.getPowerSkillIds() ?? [];
    }
    return cfg?.getSuperPowerSkillIds() ?? [];
}

function _getLuckLimitModifierByCo(calculatorData: DamageCalculatorData): { lower: number; upper: number } {
    const gameConfig = calculatorData.gameConfig;
    const attackerData = calculatorData.attackerData;
    let lowerModifier = 0;
    let upperModifier = 0;
    for (const skillId of _getCoSkillIdArray(gameConfig, attackerData.coId, attackerData.coSkillType)) {
        const offsets = CoSkills_Utils_Persistent_SelfUnitCommonAttributes_LuckRangeOffsets.getTotalOffsetForDamageCalculatorPanel({
            cfg: gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfUnitCommonAttributes(),
            gameConfig,
            unitTypeId: attackerData.unitType,
            tileTypeId: attackerData.tileType,
            weatherTypeId: calculatorData.weatherType,
            isCoOnboard: attackerData.coOnboard,
        });
        lowerModifier += offsets.lower;
        upperModifier += offsets.upper;
    }
    return { lower: lowerModifier, upper: upperModifier };
}

function _getAttackerLuckLimit(calculatorData: DamageCalculatorData): { lower: number; upper: number } {
    const attackerData = calculatorData.attackerData;
    const limitFromCo = _getLuckLimitModifierByCo(calculatorData);
    return {
        lower: attackerData.lowerLuck + limitFromCo.lower,
        upper: attackerData.upperLuck + limitFromCo.upper,
    };
}

function _getTileDefenseAmountForUnit({
    gameConfig,
    unitType,
    unitHp,
    tileType,
    weatherType,
    tileCustomBuildingData,
    coId,
    coSkillType,
    isCoOnboard,
}: {
    gameConfig: GameConfigs_GameConfig.GameConfig;
    unitType: number;
    unitHp: number;
    tileType: number;
    weatherType: number;
    tileCustomBuildingData: AuxiliaryTypes_AuxiliaryTypes.Undefinable<TileCustomBuildingData>;
    coId: number;
    coSkillType: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
    isCoOnboard: boolean;
}): number {
    const tileTemplateCfg = Helpers_Misc.getExisted(gameConfig.getTileTemplateCfg(tileType));
    if (!Tiles_Utils_Common.checkCanDefendUnit({
        templateCfg: tileTemplateCfg,
        customBuildingData: tileCustomBuildingData,
        gameConfig,
        unitType,
    })) {
        return 0;
    }

    const rawDefenseAmount = Tiles_Utils_Common.getDefenseAmount(tileTemplateCfg, tileCustomBuildingData);
    for (const skillId of _getCoSkillIdArray(gameConfig, coId, coSkillType)) {
        const cfg = gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfUnitCommonAttributes();
        if (
            cfg?.getReceiveFullTileDefenseWhenDamaged()?.getIsEnabled()
            && CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions.checkIsMeetForDamageCalculatorPanel({
                conditions: cfg.getConditions(),
                gameConfig,
                unitTypeId: unitType,
                tileTypeId: tileType,
                weatherTypeId: weatherType,
                isCoOnboard,
            })
        ) {
            return rawDefenseAmount;
        }
    }

    return rawDefenseAmount * Units_Utils_Common.getNormalizedHp(unitHp) / Units_Utils_Common.getNormalizedHp(Units_Constants.Hp.MaxHp);
}

function _getAttackModifierByCo(isCounter: boolean, calculatorData: DamageCalculatorData): number {
    const attackerData = calculatorData.attackerData;
    if ((attackerData.coId === Cos_Constants.CoId.Empty) || (attackerData.coSkillType == null)) {
        return 0;
    }
    const gameConfig = calculatorData.gameConfig;
    const tileCfg = Helpers_Misc.getExisted(gameConfig.getTileTemplateCfg(attackerData.tileType));
    const tileDefenseAmount = Tiles_Utils_Common.getDefenseAmount(tileCfg, attackerData.tileCustomBuildingData);
    const canTileDefendUnit = Tiles_Utils_Common.checkCanDefendUnit({
        gameConfig,
        templateCfg: tileCfg,
        customBuildingData: attackerData.tileCustomBuildingData,
        unitType: attackerData.unitType,
    });
    const getOwnTilesCount = Helpers_Misc.createLazyFunc2(() => attackerData.citiesCount);
    let modifier = 0;
    for (const skillId of _getCoSkillIdArray(gameConfig, attackerData.coId, attackerData.coSkillType)) {
        modifier += CoSkills_Utils_Persistent_SelfUnitCommonAttributes_OffensePercentOffsets.getTotalOffsetPctForDamageCalculatorPanel({
            cfg: gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfUnitCommonAttributes(),
            gameConfig,
            unitTypeId: attackerData.unitType,
            tileTypeId: attackerData.tileType,
            weatherTypeId: calculatorData.weatherType,
            fund: attackerData.fund,
            promotion: attackerData.unitPromotion,
            hp: attackerData.unitHp,
            isCounter,
            isCoOnboard: attackerData.coOnboard,
            tileDefenseAmount,
            canTileDefendUnit,
            getOwnTilesCount,
        });
    }
    return modifier;
}

function _getAttackModifierByWeather(calculatorData: DamageCalculatorData): number {
    const gameConfig = calculatorData.gameConfig;
    const weatherType = calculatorData.weatherType;
    const offenseBonusCfg = gameConfig.getWeatherCfg(weatherType)?.getOffenseBonus();
    if (offenseBonusCfg == null) {
        return 0;
    }
    const attackerData = calculatorData.attackerData;
    const modifier = offenseBonusCfg[2];
    if (
        !modifier
        || !gameConfig.checkIsUnitTypeInCategory(attackerData.unitType, offenseBonusCfg[0])
        || !gameConfig.checkIsTileTypeInCategory(attackerData.tileType, offenseBonusCfg[1])
    ) {
        return 0;
    }
    for (const skillId of _getCoSkillIdArray(gameConfig, attackerData.coId, attackerData.coSkillType)) {
        if (CoSkills_Utils_Persistent_SelfUnitCommonAttributes_ImmuneToWeathers.checkIsImmuneToWeatherForDamageCalculatorPanel({
            cfg: gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfUnitCommonAttributes(),
            gameConfig,
            unitTypeId: attackerData.unitType,
            tileTypeId: attackerData.tileType,
            weatherTypeId: weatherType,
            isCoOnboard: attackerData.coOnboard,
        })) {
            return 0;
        }
    }
    return modifier;
}

function _getAttackerOffensePierce(calculatorData: DamageCalculatorData): number[] {
    const result = new Array<number>(6).fill(0);
    const attackerData = calculatorData.attackerData;
    if ((attackerData.coId === Cos_Constants.CoId.Empty) || (attackerData.coSkillType == null)) {
        return result;
    }
    const gameConfig = calculatorData.gameConfig;
    for (const skillId of _getCoSkillIdArray(gameConfig, attackerData.coId, attackerData.coSkillType)) {
        const commonCfg = gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfUnitCommonAttributes();
        const cfg = commonCfg?.getArmorPenetrations();
        if (
            (cfg != null)
            && CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions.checkIsMeetForDamageCalculatorPanel({
                conditions: commonCfg?.getConditions(),
                gameConfig,
                unitTypeId: attackerData.unitType,
                tileTypeId: attackerData.tileType,
                weatherTypeId: calculatorData.weatherType,
                isCoOnboard: attackerData.coOnboard,
            })
        ) {
            result[0] += cfg.getPierceTilePct();
            result[1] += cfg.getPiercePromotionPct();
            result[2] += cfg.getPierceCoPct();
            result[3] += cfg.getPierceGlobalTilePct();
            result[4] += cfg.getPierceRulePct();
            result[5] += cfg.getPierceWarEventPct();
        }
    }
    return result;
}

function _getAttackBonusMultiplier(isCounter: boolean, calculatorData: DamageCalculatorData): number {
    const gameConfig = calculatorData.gameConfig;
    const attackerData = calculatorData.attackerData;
    const commandTowerTemplateCfg = gameConfig.getTileTemplateCfg(Tiles_Constants_Common.TileTypeId.CommandTower);
    const amountFromPromotion = gameConfig.getUnitPromotionAttackBonus(attackerData.unitPromotion);
    const amountFromWarRule = attackerData.offenseBonus;
    const amountFromGlobalTiles = attackerData.towersCount * (commandTowerTemplateCfg == null ? 0 : commandTowerTemplateCfg.getGlobalAttackBonus());
    const amountFromCo = _getAttackModifierByCo(isCounter, calculatorData);
    const totalAmount = amountFromWarRule
        + amountFromPromotion
        + amountFromCo
        + _getAttackModifierByWeather(calculatorData)
        + amountFromGlobalTiles;
    return Math.max(1 + totalAmount / 100, 0);
}

function _getDefenseModifierByCo(calculatorData: DamageCalculatorData): number {
    const defenderData = calculatorData.defenderData;
    if ((defenderData.coId === Cos_Constants.CoId.Empty) || (defenderData.coSkillType == null)) {
        return 0;
    }
    const gameConfig = calculatorData.gameConfig;
    const tileCfg = Helpers_Misc.getExisted(gameConfig.getTileTemplateCfg(defenderData.tileType));
    const tileDefenseAmount = Tiles_Utils_Common.getDefenseAmount(tileCfg, defenderData.tileCustomBuildingData);
    const getOwnTilesCount = Helpers_Misc.createLazyFunc2(() => defenderData.towersCount);
    const canTileDefendUnit = Tiles_Utils_Common.checkCanDefendUnit({
        gameConfig,
        templateCfg: tileCfg,
        customBuildingData: defenderData.tileCustomBuildingData,
        unitType: defenderData.unitType,
    });
    let modifier = 0;
    for (const skillId of _getCoSkillIdArray(gameConfig, defenderData.coId, defenderData.coSkillType)) {
        modifier += CoSkills_Utils_Persistent_SelfUnitCommonAttributes_DefensePercentOffsets.getTotalDefensePercentOffsetForDamageCalculatorPanel({
            cfg: gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfUnitCommonAttributes(),
            gameConfig,
            unitTypeId1: calculatorData.attackerData.unitType,
            unitTypeId2: defenderData.unitType,
            tileTypeId2: defenderData.tileType,
            weatherTypeId: calculatorData.weatherType,
            isCoOnboard: defenderData.coOnboard,
            fund: defenderData.fund,
            promotion: defenderData.unitPromotion,
            hp: defenderData.unitHp,
            tileDefenseAmount,
            canTileDefendUnit,
            getOwnTilesCount,
        });
    }
    return modifier;
}

function _getDefenseBonusMultiplier(calculatorData: DamageCalculatorData): number {
    const gameConfig = calculatorData.gameConfig;
    const defenderData = calculatorData.defenderData;
    const commandTowerTemplateCfg = gameConfig.getTileTemplateCfg(Tiles_Constants_Common.TileTypeId.CommandTower);
    const amountFromPromotion = gameConfig.getUnitPromotionDefenseBonus(defenderData.unitPromotion);
    const amountFromCo = _getDefenseModifierByCo(calculatorData);
    const amountFromGlobalTiles = defenderData.towersCount * (commandTowerTemplateCfg == null ? 0 : commandTowerTemplateCfg.getGlobalDefenseBonus());
    const amountFromTile = _getTileDefenseAmountForUnit({
        gameConfig,
        unitType: defenderData.unitType,
        unitHp: defenderData.unitHp,
        tileType: defenderData.tileType,
        weatherType: calculatorData.weatherType,
        tileCustomBuildingData: defenderData.tileCustomBuildingData,
        coId: defenderData.coId,
        coSkillType: defenderData.coSkillType,
        isCoOnboard: defenderData.coOnboard,
    });
    const pierce = _getAttackerOffensePierce(calculatorData);
    return DamageCalculators_Utils.getDamageMultiplierForDefenseBonus(
        gameConfig,
        amountFromTile * (100 - pierce[0]) / 100
        + amountFromPromotion * (100 - pierce[1]) / 100
        + amountFromCo * (100 - pierce[2]) / 100
        + amountFromGlobalTiles * (100 - pierce[3]) / 100
        + defenderData.defenseBonus * (100 - pierce[4]) / 100,
    );
}

function _getAttackDamage(
    luckValue: number,
    isCounter: boolean,
    calculatorData: DamageCalculatorData,
    cfgAttackDamage: number,
): number {
    const attackerHp = calculatorData.attackerData.unitHp;
    if (attackerHp <= 0) {
        return 0;
    }
    const attackBonusMultiplier = _getAttackBonusMultiplier(isCounter, calculatorData);
    const defenseBonusMultiplier = _getDefenseBonusMultiplier(calculatorData);
    return Math.max(
        0,
        Math.floor(
            0.000001
            + (cfgAttackDamage * attackBonusMultiplier + luckValue)
            * (Units_Utils_Common.getNormalizedHp(attackerHp) / 10)
            * defenseBonusMultiplier,
        ),
    );
}

export function getAttackDamageInfoArray(
    calculatorData: DamageCalculatorData,
    isCounter: boolean,
): DamageInfo[] {
    const cfgAttackDamage = _getCfgDamage({
        gameConfig: calculatorData.gameConfig,
        attackerUnitType: calculatorData.attackerData.unitType,
        defenderUnitType: calculatorData.defenderData.unitType,
        weaponType: calculatorData.attackerData.unitWeaponType,
    });
    if (cfgAttackDamage == null) {
        return [];
    }

    const damageInfoArray: DamageInfo[] = [];
    const luckLimit = _getAttackerLuckLimit(calculatorData);
    for (let luckValue = luckLimit.lower; luckValue <= luckLimit.upper; ++luckValue) {
        const damage = _getAttackDamage(luckValue, isCounter, calculatorData, cfgAttackDamage);
        const existing = damageInfoArray.find(v => v.damage === damage);
        if (existing) {
            ++existing.times;
        } else {
            damageInfoArray.push({ damage, times: 1, possibility: 0 });
        }
    }

    const totalTimes = Math.max(1, luckLimit.upper - luckLimit.lower + 1);
    for (const info of damageInfoArray) {
        info.possibility = info.times / totalTimes;
    }
    return damageInfoArray.sort((a, b) => a.damage - b.damage);
}

export function getAttackDamageRange(
    calculatorData: DamageCalculatorData,
    isCounter: boolean,
): DamageRange | null {
    const cfgAttackDamage = _getCfgDamage({
        gameConfig: calculatorData.gameConfig,
        attackerUnitType: calculatorData.attackerData.unitType,
        defenderUnitType: calculatorData.defenderData.unitType,
        weaponType: calculatorData.attackerData.unitWeaponType,
    });
    if (cfgAttackDamage == null) {
        return null;
    }
    const luckLimit = _getAttackerLuckLimit(calculatorData);
    return {
        minDamage: _getAttackDamage(luckLimit.lower, isCounter, calculatorData, cfgAttackDamage),
        maxDamage: _getAttackDamage(luckLimit.upper, isCounter, calculatorData, cfgAttackDamage),
    };
}

export function computeDamageCalculatorResult(calculatorData: DamageCalculatorData): DamageCalculatorResult {
    const attackInfoArray = getAttackDamageInfoArray(calculatorData, false);
    const attackMin = attackInfoArray.length > 0 ? attackInfoArray[0].damage : null;
    const attackMax = attackInfoArray.length > 0 ? attackInfoArray[attackInfoArray.length - 1].damage : null;

    const revised: DamageInfo[] = attackInfoArray.length > 0
        ? attackInfoArray
        : [{ damage: 0, times: 1, possibility: 1 }];

    const counterMap = new Map<number, { range: DamageRange | null; possibility: number }>();
    for (const info of revised) {
        const unitHp = Math.max(calculatorData.defenderData.unitHp - info.damage, 0);
        const normalizedHp = Units_Utils_Common.getNormalizedHp(unitHp);
        const existing = counterMap.get(normalizedHp);
        if (existing != null) {
            existing.possibility += info.possibility;
            continue;
        }
        const swapped = cloneCalculatorData(calculatorData);
        [swapped.attackerData, swapped.defenderData] = [swapped.defenderData, swapped.attackerData];
        swapped.attackerData.unitHp = unitHp;
        counterMap.set(normalizedHp, {
            range: getAttackDamageRange(swapped, true),
            possibility: info.possibility,
        });
    }

    const counterSummaries: CounterDamageSummary[] = [];
    for (const [normalizedHp, entry] of counterMap) {
        counterSummaries.push({
            normalizedHp,
            possibility: entry.possibility,
            range: entry.range,
        });
    }

    return {
        attackMin,
        attackMax,
        attackInfoArray,
        counterSummaries,
    };
}
