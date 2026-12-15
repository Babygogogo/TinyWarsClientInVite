import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeftRight, Calculator, CloudSun, Download, HelpCircle, Save } from "lucide-react";
import {
    AuxiliaryTypes_DamageCalculatorPlayerData,
    Common_View_CommonDamageCalculatorPanel,
    Cos_Constants,
    CoSkills_Constants,
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions,
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_DefensePercentOffsets,
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_ImmuneToWeathers,
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_LuckRangeOffsets,
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_OffensePercentOffsets,
    DamageCalculators_Utils,
    FloatText,
    ForceSkins_Utils,
    GameConfigs_GameConfig,
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Helpers_Text,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    PlayerRules_Constants,
    Players_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Tiles_Constants_Common,
    Tiles_Utils_Common,
    Units_Constants,
    Units_Unit,
    Units_Utils_Common,
    type AuxiliaryTypes_AuxiliaryTypes,
    type BaseWar_Model_War,
    type GamePanels_Types,
} from "../../../../internal.ts";
import type { TileCustomBuildingData } from "../../../../proto/schema/CommonProto/WarSerialization/TileCustomBuildingData.ts";
import { CoEyeImage, TileSprite, UnitSprite } from "../../../components/GameSprites.tsx";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

type CalculatorData = NonNullable<Common_View_CommonDamageCalculatorPanel.OpenData["data"]>;

interface DamageInfo {
    damage      : number;
    times       : number;
    possibility : number;
}

interface DamageRange {
    minDamage : number;
    maxDamage : number;
}

let _savedData: CalculatorData | null = null;

function cloneCalculatorData(data: CalculatorData): CalculatorData {
    return {
        gameConfig   : data.gameConfig,
        weatherType  : data.weatherType,
        attackerData : data.attackerData.clone(),
        defenderData : data.defenderData.clone(),
    };
}

async function createDefaultCalculatorData(): Promise<CalculatorData> {
    const gameConfig = await GameConfigs_Provider.getLatestGameConfig();
    return {
        gameConfig,
        weatherType  : gameConfig.getDefaultWeatherType(),
        attackerData : Common_View_CommonDamageCalculatorPanel.Panel.createDefaultPlayerData(gameConfig),
        defenderData : Common_View_CommonDamageCalculatorPanel.Panel.createDefaultPlayerData(gameConfig),
    };
}

function getNextCoSkillType(
    gameConfig : GameConfigs_GameConfig.GameConfig,
    coId       : number,
    skillType  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<CoSkills_Constants.SkillTypeId>,
): CoSkills_Constants.SkillTypeId | null {
    if (coId === Cos_Constants.CoId.Empty) {
        return null;
    }
    const cfg = gameConfig.getCoBasicCfg(coId);
    if (skillType == null) {
        return CoSkills_Constants.SkillTypeId.Passive;
    } else if (skillType === CoSkills_Constants.SkillTypeId.Passive) {
        return cfg?.getPowerSkillIds()?.length
            ? CoSkills_Constants.SkillTypeId.Power
            : getNextCoSkillType(gameConfig, coId, CoSkills_Constants.SkillTypeId.Power);
    } else if (skillType === CoSkills_Constants.SkillTypeId.Power) {
        return cfg?.getSuperPowerSkillIds()?.length
            ? CoSkills_Constants.SkillTypeId.SuperPower
            : getNextCoSkillType(gameConfig, coId, CoSkills_Constants.SkillTypeId.SuperPower);
    }
    return null;
}

function getNextUnitWeaponType(
    gameConfig : GameConfigs_GameConfig.GameConfig,
    unitType   : number,
    weaponType : AuxiliaryTypes_AuxiliaryTypes.Undefinable<Units_Constants.WeaponTypeId>,
): Units_Constants.WeaponTypeId | null {
    const cfg = gameConfig.getUnitTemplateCfg(unitType);
    if (weaponType == null) {
        return cfg?.getPrimaryWeaponMaxAmmo() != null
            ? Units_Constants.WeaponTypeId.Primary
            : getNextUnitWeaponType(gameConfig, unitType, Units_Constants.WeaponTypeId.Primary);
    } else if (weaponType === Units_Constants.WeaponTypeId.Primary) {
        return gameConfig.checkHasSecondaryWeapon(unitType)
            ? Units_Constants.WeaponTypeId.Secondary
            : getNextUnitWeaponType(gameConfig, unitType, Units_Constants.WeaponTypeId.Secondary);
    }
    return null;
}

function getWeaponTypeName(weaponType: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Units_Constants.WeaponTypeId>): string {
    if (weaponType == null) {
        return Lang_Utils.getText(Lang_TextType.TextType.None);
    }
    return Lang_Utils.getText(
        weaponType === Units_Constants.WeaponTypeId.Primary
            ? Lang_TextType.TextType.B0692
            : Lang_TextType.TextType.B0693,
    );
}

function doReviseWeaponType(
    gameConfig  : GameConfigs_GameConfig.GameConfig,
    playerData1 : AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData,
    playerData2 : AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData,
): void {
    const armorType2 = Helpers_Misc.getExisted(gameConfig.getUnitTemplateCfg(playerData2.unitType)?.getArmorTypeId());
    const damageCfg = (gameConfig.getDamageChartCfgs(playerData1.unitType) ?? {})[armorType2];
    if ((damageCfg[Units_Constants.WeaponTypeId.Primary].getDamage() != null) && (playerData1.hasPrimaryAmmo)) {
        playerData1.unitWeaponType = Units_Constants.WeaponTypeId.Primary;
    } else if (damageCfg[Units_Constants.WeaponTypeId.Secondary].getDamage() != null) {
        playerData1.unitWeaponType = Units_Constants.WeaponTypeId.Secondary;
    } else {
        playerData1.unitWeaponType = null;
    }
}

function reviseAllWeaponTypes(data: CalculatorData): void {
    doReviseWeaponType(data.gameConfig, data.attackerData, data.defenderData);
    doReviseWeaponType(data.gameConfig, data.defenderData, data.attackerData);
}

function createPlayerDataForUnit(
    attackerUnit: Units_Unit.Unit,
): AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData {
    const attackerPlayerIndex = attackerUnit.getPlayerIndex();
    const attackerPlayer = attackerUnit.getPlayer();
    const attackerGridIndex = attackerUnit.getGridIndex();
    const war = attackerUnit.getWar();
    const tileMap = war.getTileMap();
    const gameConfig = war.getGcData();
    const commonSettingsManager = war.getCommonSettingManager();
    const hasFog = war.getFogMap().checkHasFogCurrently();
    const attackerTile = tileMap.getTile(attackerGridIndex);
    const allTiles = tileMap.getAllTiles();
    const allCities = allTiles.filter(v => v.getTileTypeId() === Tiles_Constants_Common.TileTypeId.City);
    const allCommandTowers = allTiles.filter(v => v.getTileTypeId() === Tiles_Constants_Common.TileTypeId.CommandTower);
    const watcherTeamIndexes = war.getPlayerManager().getWatcherTeamIndexesForSelf();
    const canSeeHiddenInfo = (!hasFog) || (watcherTeamIndexes.has(attackerPlayer.getTeamIndex()));
    const playerRule = commonSettingsManager.getPlayerRule(attackerPlayerIndex);
    const getIsAffectedByCo = Helpers_Misc.createLazyFunc((): boolean => {
        if ((attackerUnit.getIsCoOnboard()) || (!gameConfig.getCoBasicCfg(attackerPlayer.getCoId())?.getMaxBoardCount())) {
            return true;
        }
        const distance = attackerGridIndex.getMinDistance(attackerPlayer.getCoGridIndexListOnMap());
        return (distance != null) && (distance <= attackerPlayer.getCoZoneRadius());
    });
    return new AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData({
        coId        : attackerPlayer.getCoId(),
        coSkillType : attackerPlayer.checkCoIsUsingActiveSkill()
            ? attackerPlayer.getCoUsingSkillType()
            : (getIsAffectedByCo() ? CoSkills_Constants.SkillTypeId.Passive : null),
        unitType               : attackerUnit.getUnitTypeId(),
        unitHp                 : attackerUnit.getCurrentHp(),
        unitWeaponType         : null,
        unitPromotion          : attackerUnit.getCurrentPromotion(),
        tileType               : attackerTile.getTileTypeId(),
        tileCustomBuildingData : attackerTile.getCustomBuildingData(),
        towersCount            : allCommandTowers.filter(v => v.getPlayerIndex() === attackerPlayerIndex).length,
        offenseBonus           : playerRule.getAttackPowerModifier(),
        defenseBonus           : playerRule.getDefenseModifier(),
        upperLuck              : playerRule.getLuckUpperLimit(),
        lowerLuck              : playerRule.getLuckLowerLimit(),
        hasPrimaryAmmo         : !!attackerUnit.getPrimaryWeaponCurrentAmmo(),
        coOnboard              : attackerUnit.getIsCoOnboard(),
        fund                   : canSeeHiddenInfo ? attackerPlayer.getFund() : 0,
        citiesCount            : canSeeHiddenInfo ? allCities.filter(v => v.getPlayerIndex() === attackerPlayerIndex).length : 0,
    });
}

function getCoSkillIdArray(
    gameConfig : GameConfigs_GameConfig.GameConfig,
    coId       : number,
    skillType  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<CoSkills_Constants.SkillTypeId>,
): number[] {
    if (skillType == null) {
        return [];
    }
    const cfg = gameConfig.getCoBasicCfg(coId);
    if (skillType === CoSkills_Constants.SkillTypeId.Passive) {
        return cfg?.getPassiveSkillIds() ?? [];
    } else if (skillType === CoSkills_Constants.SkillTypeId.Power) {
        return cfg?.getPowerSkillIds() ?? [];
    }
    return cfg?.getSuperPowerSkillIds() ?? [];
}

function getCfgDamage({
    gameConfig,
    attackerUnitType,
    defenderUnitType,
    weaponType,
}: {
    gameConfig       : GameConfigs_GameConfig.GameConfig;
    attackerUnitType : number;
    defenderUnitType : number;
    weaponType       : AuxiliaryTypes_AuxiliaryTypes.Undefinable<Units_Constants.WeaponTypeId>;
}): AuxiliaryTypes_AuxiliaryTypes.Undefinable<number> {
    if (weaponType == null) {
        return null;
    }
    const armorType = Helpers_Misc.getExisted(gameConfig.getUnitTemplateCfg(defenderUnitType)?.getArmorTypeId());
    return Helpers_Misc.getExisted(gameConfig.getDamageChartCfgs(attackerUnitType))[armorType][weaponType].getDamage();
}

function getAttackerLuckLimit(calculatorData: CalculatorData): { lower: number; upper: number } {
    const gameConfig = calculatorData.gameConfig;
    const attackerData = calculatorData.attackerData;
    let lowerModifier = 0;
    let upperModifier = 0;
    for (const skillId of getCoSkillIdArray(gameConfig, attackerData.coId, attackerData.coSkillType)) {
        const offsets = CoSkills_Utils_Persistent_SelfUnitCommonAttributes_LuckRangeOffsets.getTotalOffsetForDamageCalculatorPanel({
            cfg           : gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfUnitCommonAttributes(),
            gameConfig,
            unitTypeId    : attackerData.unitType,
            tileTypeId    : attackerData.tileType,
            weatherTypeId : calculatorData.weatherType,
            isCoOnboard   : attackerData.coOnboard,
        });
        lowerModifier += offsets.lower;
        upperModifier += offsets.upper;
    }
    return {
        lower : attackerData.lowerLuck + lowerModifier,
        upper : attackerData.upperLuck + upperModifier,
    };
}

function getTileDefenseAmountForUnit({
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
    gameConfig             : GameConfigs_GameConfig.GameConfig;
    unitType               : number;
    unitHp                 : number;
    tileType               : number;
    weatherType            : number;
    tileCustomBuildingData : AuxiliaryTypes_AuxiliaryTypes.Undefinable<TileCustomBuildingData>;
    coId                   : number;
    coSkillType            : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
    isCoOnboard            : boolean;
}): number {
    const tileTemplateCfg = Helpers_Misc.getExisted(gameConfig.getTileTemplateCfg(tileType));
    if (!Tiles_Utils_Common.checkCanDefendUnit({
        templateCfg        : tileTemplateCfg,
        customBuildingData : tileCustomBuildingData,
        gameConfig,
        unitType,
    })) {
        return 0;
    }

    const rawDefenseAmount = Tiles_Utils_Common.getDefenseAmount(tileTemplateCfg, tileCustomBuildingData);
    for (const skillId of getCoSkillIdArray(gameConfig, coId, coSkillType)) {
        const skillCfg = gameConfig.getCoSkillCfg(skillId);
        if (skillCfg == null) {
            continue;
        }
        const cfg = skillCfg.getPersistent()?.getSelfUnitCommonAttributes();
        if ((cfg?.getReceiveFullTileDefenseWhenDamaged()?.getIsEnabled())
            && (CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions.checkIsMeetForDamageCalculatorPanel({
                conditions    : cfg.getConditions(),
                gameConfig,
                unitTypeId    : unitType,
                tileTypeId    : tileType,
                weatherTypeId : weatherType,
                isCoOnboard,
            }))
        ) {
            return rawDefenseAmount;
        }
    }

    return rawDefenseAmount * Units_Utils_Common.getNormalizedHp(unitHp) / Units_Utils_Common.getNormalizedHp(Units_Constants.Hp.MaxHp);
}

function getAttackModifierByCo({
    isCounter,
    calculatorData,
}: {
    isCounter      : boolean;
    calculatorData : CalculatorData;
}): number {
    const attackerData = calculatorData.attackerData;
    const attackerCoId = attackerData.coId;
    const attackerCoSkillType = attackerData.coSkillType;
    if ((attackerCoId === Cos_Constants.CoId.Empty) || (attackerCoSkillType == null)) {
        return 0;
    }

    const gameConfig = calculatorData.gameConfig;
    const attackerTileCfg = Helpers_Misc.getExisted(gameConfig.getTileTemplateCfg(attackerData.tileType));
    const attackerTileDefenseAmount = Tiles_Utils_Common.getDefenseAmount(attackerTileCfg, attackerData.tileCustomBuildingData);
    const canAttackerTileDefendUnit = Tiles_Utils_Common.checkCanDefendUnit({
        gameConfig,
        templateCfg        : attackerTileCfg,
        customBuildingData : attackerData.tileCustomBuildingData,
        unitType           : attackerData.unitType,
    });
    const getOwnTilesCount = Helpers_Misc.createLazyFunc2(() => attackerData.citiesCount);
    let modifier = 0;
    for (const skillId of getCoSkillIdArray(gameConfig, attackerCoId, attackerCoSkillType)) {
        modifier += CoSkills_Utils_Persistent_SelfUnitCommonAttributes_OffensePercentOffsets.getTotalOffsetPctForDamageCalculatorPanel({
            cfg               : gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfUnitCommonAttributes(),
            gameConfig,
            unitTypeId        : attackerData.unitType,
            tileTypeId        : attackerData.tileType,
            weatherTypeId     : calculatorData.weatherType,
            fund              : attackerData.fund,
            promotion         : attackerData.unitPromotion,
            hp                : attackerData.unitHp,
            isCounter,
            isCoOnboard       : attackerData.coOnboard,
            tileDefenseAmount : attackerTileDefenseAmount,
            canTileDefendUnit : canAttackerTileDefendUnit,
            getOwnTilesCount,
        });
    }
    return modifier;
}

function getAttackModifierByWeather(calculatorData: CalculatorData): number {
    const gameConfig = calculatorData.gameConfig;
    const weatherType = calculatorData.weatherType;
    const offenseBonusCfg = gameConfig.getWeatherCfg(weatherType)?.getOffenseBonus();
    if (offenseBonusCfg == null) {
        return 0;
    }

    const attackerData = calculatorData.attackerData;
    const modifier = offenseBonusCfg[2];
    if ((!modifier)
        || (!gameConfig.checkIsUnitTypeInCategory(attackerData.unitType, offenseBonusCfg[0]))
        || (!gameConfig.checkIsTileTypeInCategory(attackerData.tileType, offenseBonusCfg[1]))
    ) {
        return 0;
    }

    for (const skillId of getCoSkillIdArray(gameConfig, attackerData.coId, attackerData.coSkillType)) {
        if (CoSkills_Utils_Persistent_SelfUnitCommonAttributes_ImmuneToWeathers.checkIsImmuneToWeatherForDamageCalculatorPanel({
            cfg           : gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfUnitCommonAttributes(),
            gameConfig,
            unitTypeId    : attackerData.unitType,
            tileTypeId    : attackerData.tileType,
            weatherTypeId : weatherType,
            isCoOnboard   : attackerData.coOnboard,
        })) {
            return 0;
        }
    }
    return modifier;
}

function getAttackerOffensePierce(calculatorData: CalculatorData): number[] {
    const result = new Array<number>(6).fill(0);
    const attackerData = calculatorData.attackerData;
    if ((attackerData.coId === Cos_Constants.CoId.Empty) || (attackerData.coSkillType == null)) {
        return result;
    }

    const gameConfig = calculatorData.gameConfig;
    for (const skillId of getCoSkillIdArray(gameConfig, attackerData.coId, attackerData.coSkillType)) {
        const skillCfg = gameConfig.getCoSkillCfg(skillId);
        if (skillCfg == null) {
            continue;
        }
        const commonCfg = skillCfg.getPersistent()?.getSelfUnitCommonAttributes();
        const cfg = commonCfg?.getArmorPenetrations();
        if ((cfg != null)
            && (CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions.checkIsMeetForDamageCalculatorPanel({
                conditions    : commonCfg?.getConditions(),
                gameConfig,
                unitTypeId    : attackerData.unitType,
                tileTypeId    : attackerData.tileType,
                weatherTypeId : calculatorData.weatherType,
                isCoOnboard   : attackerData.coOnboard,
            }))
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

function getAttackBonusMultiplier({
    isCounter,
    calculatorData,
}: {
    isCounter      : boolean;
    calculatorData : CalculatorData;
}): number {
    const gameConfig = calculatorData.gameConfig;
    const attackerData = calculatorData.attackerData;
    const commandTowerTemplateCfg = gameConfig.getTileTemplateCfg(Tiles_Constants_Common.TileTypeId.CommandTower);
    const amountFromPromotion = gameConfig.getUnitPromotionAttackBonus(attackerData.unitPromotion);
    const amountFromWarRule = attackerData.offenseBonus;
    const amountFromGlobalTiles = attackerData.towersCount * (commandTowerTemplateCfg == null ? 0 : commandTowerTemplateCfg.getGlobalAttackBonus());
    const amountFromCo = getAttackModifierByCo({ isCounter, calculatorData });

    const totalAmount = amountFromWarRule
        + amountFromPromotion
        + amountFromCo
        + getAttackModifierByWeather(calculatorData)
        + amountFromGlobalTiles;
    return Math.max(1 + totalAmount / 100, 0);
}

function getDefenseModifierByCo(calculatorData: CalculatorData): number {
    const defenderData = calculatorData.defenderData;
    if ((defenderData.coId === Cos_Constants.CoId.Empty) || (defenderData.coSkillType == null)) {
        return 0;
    }

    const gameConfig = calculatorData.gameConfig;
    const defenderTileCfg = Helpers_Misc.getExisted(gameConfig.getTileTemplateCfg(defenderData.tileType));
    const defenderTileDefenseAmount = Tiles_Utils_Common.getDefenseAmount(defenderTileCfg, defenderData.tileCustomBuildingData);
    const getOwnTilesCount = Helpers_Misc.createLazyFunc2(() => defenderData.towersCount);
    const canDefenderTileDefendUnit = Tiles_Utils_Common.checkCanDefendUnit({
        gameConfig,
        templateCfg        : defenderTileCfg,
        customBuildingData : defenderData.tileCustomBuildingData,
        unitType           : defenderData.unitType,
    });
    let modifier = 0;
    for (const skillId of getCoSkillIdArray(gameConfig, defenderData.coId, defenderData.coSkillType)) {
        modifier += CoSkills_Utils_Persistent_SelfUnitCommonAttributes_DefensePercentOffsets.getTotalDefensePercentOffsetForDamageCalculatorPanel({
            cfg               : gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfUnitCommonAttributes(),
            gameConfig,
            unitTypeId1       : calculatorData.attackerData.unitType,
            unitTypeId2       : defenderData.unitType,
            tileTypeId2       : defenderData.tileType,
            weatherTypeId     : calculatorData.weatherType,
            isCoOnboard       : defenderData.coOnboard,
            fund              : defenderData.fund,
            promotion         : defenderData.unitPromotion,
            hp                : defenderData.unitHp,
            tileDefenseAmount : defenderTileDefenseAmount,
            canTileDefendUnit : canDefenderTileDefendUnit,
            getOwnTilesCount,
        });
    }
    return modifier;
}

function getDefenseBonusMultiplier(calculatorData: CalculatorData): number {
    const gameConfig = calculatorData.gameConfig;
    const defenderData = calculatorData.defenderData;
    const commandTowerTemplateCfg = gameConfig.getTileTemplateCfg(Tiles_Constants_Common.TileTypeId.CommandTower);
    const amountFromPromotion = gameConfig.getUnitPromotionDefenseBonus(defenderData.unitPromotion);
    const amountFromCo = getDefenseModifierByCo(calculatorData);
    const amountFromGlobalTiles = defenderData.towersCount * (commandTowerTemplateCfg == null ? 0 : commandTowerTemplateCfg.getGlobalDefenseBonus());
    const amountFromTile = getTileDefenseAmountForUnit({
        gameConfig,
        unitType               : defenderData.unitType,
        unitHp                 : defenderData.unitHp,
        tileType               : defenderData.tileType,
        weatherType            : calculatorData.weatherType,
        tileCustomBuildingData : defenderData.tileCustomBuildingData,
        coId                   : defenderData.coId,
        coSkillType            : defenderData.coSkillType,
        isCoOnboard            : defenderData.coOnboard,
    });
    const attackerOffensePierce = getAttackerOffensePierce(calculatorData);

    return DamageCalculators_Utils.getDamageMultiplierForDefenseBonus(
        gameConfig,
        amountFromTile * (100 - attackerOffensePierce[0]) / 100
        + amountFromPromotion * (100 - attackerOffensePierce[1]) / 100
        + amountFromCo * (100 - attackerOffensePierce[2]) / 100
        + amountFromGlobalTiles * (100 - attackerOffensePierce[3]) / 100
        + defenderData.defenseBonus * (100 - attackerOffensePierce[4]) / 100,
    );
}

function getAttackDamage({
    luckValue,
    isCounter,
    calculatorData,
    cfgAttackDamage,
}: {
    luckValue       : number;
    isCounter       : boolean;
    calculatorData  : CalculatorData;
    cfgAttackDamage : number;
}): number {
    const attackerHp = calculatorData.attackerData.unitHp;
    if (attackerHp <= 0) {
        return 0;
    }

    const attackBonusMultiplier = getAttackBonusMultiplier({ isCounter, calculatorData });
    const defenseBonusMultiplier = getDefenseBonusMultiplier(calculatorData);
    return Math.max(0, Math.floor(
        0.000001
        + (cfgAttackDamage * attackBonusMultiplier + luckValue)
        * (Units_Utils_Common.getNormalizedHp(attackerHp) / 10)
        * defenseBonusMultiplier,
    ));
}

function getAttackDamageInfoArray(calculatorData: CalculatorData, isCounter: boolean): DamageInfo[] {
    const cfgAttackDamage = getCfgDamage({
        gameConfig       : calculatorData.gameConfig,
        attackerUnitType : calculatorData.attackerData.unitType,
        defenderUnitType : calculatorData.defenderData.unitType,
        weaponType       : calculatorData.attackerData.unitWeaponType,
    });
    if (cfgAttackDamage == null) {
        return [];
    }

    const damageInfoArray: DamageInfo[] = [];
    const attackerLuckLimit = getAttackerLuckLimit(calculatorData);
    for (let luckValue = attackerLuckLimit.lower; luckValue <= attackerLuckLimit.upper; ++luckValue) {
        const damage = getAttackDamage({
            luckValue,
            isCounter,
            calculatorData,
            cfgAttackDamage,
        });
        const info = damageInfoArray.find(v => v.damage === damage);
        if (info) {
            ++info.times;
        } else {
            damageInfoArray.push({ damage, times : 1, possibility : 0 });
        }
    }

    const totalTimes = attackerLuckLimit.upper - attackerLuckLimit.lower + 1;
    for (const info of damageInfoArray) {
        info.possibility = info.times / totalTimes;
    }
    return damageInfoArray.sort((v1, v2) => v1.damage - v2.damage);
}

function getAttackDamageRange(calculatorData: CalculatorData, isCounter: boolean): DamageRange | null {
    const cfgAttackDamage = getCfgDamage({
        gameConfig       : calculatorData.gameConfig,
        attackerUnitType : calculatorData.attackerData.unitType,
        defenderUnitType : calculatorData.defenderData.unitType,
        weaponType       : calculatorData.attackerData.unitWeaponType,
    });
    if (cfgAttackDamage == null) {
        return null;
    }

    const attackerLuckLimit = getAttackerLuckLimit(calculatorData);
    return {
        minDamage : getAttackDamage({ luckValue : attackerLuckLimit.lower, isCounter, calculatorData, cfgAttackDamage }),
        maxDamage : getAttackDamage({ luckValue : attackerLuckLimit.upper, isCounter, calculatorData, cfgAttackDamage }),
    };
}

function PlayerColumn({
    title,
    playerIndex,
    war,
    gameConfig,
    playerData,
    onMutate,
}: {
    title       : string;
    playerIndex : number;
    war         : BaseWar_Model_War.War | null;
    gameConfig  : GameConfigs_GameConfig.GameConfig;
    playerData  : AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData;
    onMutate    : (fn: (d: AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData) => void, reviseWeapon?: boolean) => void;
}): ReactNode {
    const skinId = war == null
        ? ForceSkins_Utils.getDefaultSkinId(playerIndex)
        : ForceSkins_Utils.getFinalSkinId(war, playerIndex);

    const tileCfg = gameConfig.getTileTemplateCfg(playerData.tileType);
    const tileObjectType = gameConfig.getTileObjectTypeByTileType(playerData.tileType) ?? -1;
    const tileBaseType = gameConfig.getTileBaseTypeByTileType(playerData.tileType) ?? -1;
    const isValidPlayerForTile = tileObjectType >= 0
        && (gameConfig.getTileTemplateCfg(playerData.tileType) != null)
        && playerIndex > 0;
    const tileSkinId = isValidPlayerForTile ? skinId : ForceSkins_Utils.getDefaultSkinId(Players_Constants.PlayerIndex.Neutral);

    const openIntInput = (
        getTitle     : () => string,
        currentValue : number,
        minValue     : number,
        maxValue     : number,
        applyValue   : (val: number) => void,
    ): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle,
            currentValue,
            minValue,
            maxValue,
            callback : val => onMutate(d => applyValue.call(d, val)),
        });
    };

    const skillText = playerData.coSkillType == null
        ? Lang_Utils.getText(Lang_TextType.TextType.B0829)
        : (Lang_Utils.getCoSkillTypeName(playerData.coSkillType) ?? Lang_Constants.UndefinedError);

    return (
        <div
            className="flex flex-col gap-2 rounded-xl border p-3"
            style={{
                backgroundColor : "rgba(15, 23, 42, 0.55)",
                borderColor     : "rgba(148, 163, 184, 0.22)",
            }}
        >
            <div className="flex items-center justify-between gap-2 border-b pb-2" style={{ borderColor : "rgba(148, 163, 184, 0.18)" }}>
                <span className="text-sm font-semibold" style={{ color : "var(--tw-text-primary)" }}>{title}</span>
                {war != null && (
                    <TwButton
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwUnitListPanel, {
                                war,
                                callbackForMoveCursor : () => {},
                                callbackForSelectUnit : unit => {
                                    const fresh = createPlayerDataForUnit(unit);
                                    onMutate(d => {
                                        Object.assign(d, fresh);
                                    }, true);
                                    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().BwUnitListPanel);
                                },
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0258)}
                    </TwButton>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <button
                    type="button"
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleCoIdPanel, {
                            gameConfig,
                            currentCoId        : playerData.coId,
                            availableCoIdArray : gameConfig.getAllEnabledCoArray().map(v => v.getCoId()),
                            isBan              : false,
                            callbackOnConfirm  : newCoId => onMutate(d => {
                                d.coId = newCoId;
                            }),
                        });
                    }}
                    className="rounded-lg border p-1 transition hover:border-sky-400"
                    style={{ borderColor : "rgba(148, 163, 184, 0.25)" }}
                >
                    <CoEyeImage gameConfig={gameConfig} coId={playerData.coId} skinId={skinId} width={64} height={28} />
                </button>

                <TwButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        onMutate(d => {
                            d.coSkillType = getNextCoSkillType(gameConfig, d.coId, d.coSkillType);
                        });
                    }}
                >
                    {skillText}
                </TwButton>

                <button
                    type="button"
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleUnitTypePanel, {
                            gameConfig,
                            currentUnitType  : playerData.unitType,
                            unitTypeArray    : gameConfig.getAllUnitTypeArray(),
                            playerIndex,
                            skinId           : war?.getPlayer(playerIndex).getUnitAndTileSkinId() ?? ForceSkins_Utils.getDefaultSkinId(playerIndex),
                            overridingSkinId : war == null ? undefined : ForceSkins_Utils.getRawOverridingSkinId(war, playerIndex),
                            callback         : unitType => {
                                onMutate(d => {
                                    if (d.unitType !== unitType) {
                                        d.unitType = unitType;
                                        d.hasPrimaryAmmo = !!gameConfig.getUnitTemplateCfg(unitType)?.getPrimaryWeaponMaxAmmo();
                                    }
                                }, true);
                            },
                        });
                    }}
                    className="rounded-lg border p-1 transition hover:border-sky-400"
                    style={{ borderColor : "rgba(148, 163, 184, 0.25)" }}
                >
                    <UnitSprite unitTypeId={playerData.unitType} skinId={skinId} playerIndex={playerIndex} size={30} />
                </button>

                <button
                    type="button"
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleTileTypePanel, {
                            gameConfig,
                            currentTileType : playerData.tileType,
                            tileTypeArray   : gameConfig.getTileTypeArrayForTileChart(),
                            callback        : tileType => onMutate(d => {
                                d.tileType = tileType;
                            }),
                        });
                    }}
                    className="rounded-lg border p-1 transition hover:border-sky-400"
                    style={{ borderColor : "rgba(148, 163, 184, 0.25)" }}
                >
                    <TileSprite
                        baseTypeId={tileCfg?.getToTileBaseTypeId() ?? tileBaseType}
                        objectTypeId={tileCfg?.getToTileObjectTypeId() ?? tileObjectType}
                        skinId={tileSkinId}
                        size={30}
                    />
                </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-xs sm:grid-cols-3">
                <TwButton
                    variant="secondary"
                    size="sm"
                    onClick={() => openIntInput(
                        () => Lang_Utils.getText(Lang_TextType.TextType.Hp),
                        playerData.unitHp,
                        1,
                        Units_Constants.Hp.MaxHp,
                        val => {
                            playerData.unitHp = val;
                        },
                    )}
                >
                    {`${Lang_Utils.getText(Lang_TextType.TextType.Hp)}: ${playerData.unitHp}`}
                </TwButton>

                <TwButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        onMutate(d => {
                            d.unitWeaponType = getNextUnitWeaponType(gameConfig, d.unitType, d.unitWeaponType);
                        });
                    }}
                >
                    {`${Lang_Utils.getText(Lang_TextType.TextType.B0830)}: ${getWeaponTypeName(playerData.unitWeaponType)}`}
                </TwButton>

                <TwButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        const maxProm = gameConfig.getUnitMaxPromotion();
                        onMutate(d => {
                            const nextProm = d.unitPromotion + 1;
                            d.unitPromotion = nextProm > maxProm ? 0 : nextProm;
                        });
                    }}
                >
                    {`${Lang_Utils.getText(Lang_TextType.TextType.Promotion)}: ${playerData.unitPromotion}`}
                </TwButton>

                <TwButton
                    variant="secondary"
                    size="sm"
                    onClick={() => openIntInput(
                        () => Lang_Utils.getText(Lang_TextType.TextType.B0833),
                        playerData.towersCount,
                        0,
                        999,
                        val => {
                            playerData.towersCount = val;
                        },
                    )}
                >
                    {`${Lang_Utils.getText(Lang_TextType.TextType.B0833)}: ${playerData.towersCount}`}
                </TwButton>

                <TwButton
                    variant="secondary"
                    size="sm"
                    onClick={() => openIntInput(
                        () => Lang_Utils.getText(Lang_TextType.TextType.B0183),
                        playerData.offenseBonus,
                        -10000,
                        10000,
                        val => {
                            playerData.offenseBonus = val;
                        },
                    )}
                >
                    {`${Lang_Utils.getText(Lang_TextType.TextType.B0183)}: ${playerData.offenseBonus}`}
                </TwButton>

                <TwButton
                    variant="secondary"
                    size="sm"
                    onClick={() => openIntInput(
                        () => Lang_Utils.getText(Lang_TextType.TextType.DefBonus$),
                        playerData.defenseBonus,
                        PlayerRules_Constants.DefenseModifier.MinLimit,
                        PlayerRules_Constants.DefenseModifier.MaxLimit,
                        val => {
                            playerData.defenseBonus = val;
                        },
                    )}
                >
                    {`${Lang_Utils.getText(Lang_TextType.TextType.DefBonus$)}: ${playerData.defenseBonus}`}
                </TwButton>

                <TwButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0189),
                            currentValue : playerData.lowerLuck,
                            minValue     : -10000,
                            maxValue     : playerData.upperLuck,
                            callback     : newLowerLuck => {
                                onMutate(d => {
                                    d.lowerLuck = newLowerLuck;
                                });
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
                                    getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0190),
                                    currentValue : playerData.upperLuck,
                                    minValue     : newLowerLuck,
                                    maxValue     : 10000,
                                    callback     : newUpperLuck => {
                                        onMutate(d => {
                                            d.upperLuck = newUpperLuck;
                                        });
                                    },
                                });
                            },
                        });
                    }}
                >
                    {`${Lang_Utils.getText(Lang_TextType.TextType.B1352)}: ${playerData.lowerLuck}~${playerData.upperLuck}`}
                </TwButton>

                <TwButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        onMutate(d => {
                            d.coOnboard = !d.coOnboard;
                        });
                    }}
                >
                    {`${Lang_Utils.getText(Lang_TextType.TextType.CoOnboard)}: ${Lang_Utils.getText(playerData.coOnboard ? Lang_TextType.TextType.Yes : Lang_TextType.TextType.No)}`}
                </TwButton>

                <TwButton
                    variant="secondary"
                    size="sm"
                    onClick={() => openIntInput(
                        () => Lang_Utils.getText(Lang_TextType.TextType.Fund),
                        playerData.fund,
                        -10000000,
                        10000000,
                        val => {
                            playerData.fund = val;
                        },
                    )}
                >
                    {`${Lang_Utils.getText(Lang_TextType.TextType.Fund)}: ${playerData.fund}`}
                </TwButton>

                <TwButton
                    variant="secondary"
                    size="sm"
                    onClick={() => openIntInput(
                        () => Lang_Utils.getText(Lang_TextType.TextType.B0834),
                        playerData.citiesCount,
                        0,
                        999,
                        val => {
                            playerData.citiesCount = val;
                        },
                    )}
                >
                    {`${Lang_Utils.getText(Lang_TextType.TextType.B0834)}: ${playerData.citiesCount}`}
                </TwButton>
            </div>
        </div>
    );
}

export function ReactCommonDamageCalculatorPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonDamageCalculatorPanel.OpenData>;
    openData : Common_View_CommonDamageCalculatorPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [calculatorData, setCalculatorData] = useState<CalculatorData | null>(null);

    useEffect(() => {
        let cancelled = false;
        if (!openData) {
            setCalculatorData(null);
            return;
        }
        const init = async (): Promise<void> => {
            const next = openData.data
                ? cloneCalculatorData(openData.data)
                : await createDefaultCalculatorData();
            if (openData.needReviseWeaponType) {
                reviseAllWeaponTypes(next);
            }
            if (!cancelled) {
                setCalculatorData(next);
            }
        };
        void init();
        return () => {
            cancelled = true;
        };
    }, [openData]);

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

    const mutateAttacker = (
        fn: (d: AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData) => void,
        reviseWeapon = false,
    ): void => {
        setCalculatorData(prev => {
            if (!prev) {
                return prev;
            }
            const next = cloneCalculatorData(prev);
            fn(next.attackerData);
            if (reviseWeapon) {
                reviseAllWeaponTypes(next);
            }
            return next;
        });
    };

    const mutateDefender = (
        fn: (d: AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData) => void,
        reviseWeapon = false,
    ): void => {
        setCalculatorData(prev => {
            if (!prev) {
                return prev;
            }
            const next = cloneCalculatorData(prev);
            fn(next.defenderData);
            if (reviseWeapon) {
                reviseAllWeaponTypes(next);
            }
            return next;
        });
    };

    const handleSwapPlayers = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        setCalculatorData(prev => {
            if (!prev) {
                return prev;
            }
            const next = cloneCalculatorData(prev);
            [next.attackerData, next.defenderData] = [next.defenderData, next.attackerData];
            return next;
        });
    };

    const handleCycleWeather = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        setCalculatorData(prev => {
            if (!prev) {
                return prev;
            }
            const next = cloneCalculatorData(prev);
            const typeArray = next.gameConfig.getAllWeatherTypeArray();
            next.weatherType = typeArray[(typeArray.indexOf(next.weatherType) + 1) % typeArray.length];
            return next;
        });
    };

    const handleSaveState = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        if (!calculatorData) {
            return;
        }
        _savedData = cloneCalculatorData(calculatorData);
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0288));
    };

    const handleLoadState = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        if (_savedData == null) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0289));
        } else {
            setCalculatorData(cloneCalculatorData(_savedData));
        }
    };

    let attackDamageText = Lang_Utils.getText(Lang_TextType.TextType.B0836);
    const counterTextLines: string[] = [];

    if (calculatorData) {
        const attackDamageInfoArray = getAttackDamageInfoArray(calculatorData, false);
        if (attackDamageInfoArray.length > 0) {
            attackDamageText = `${attackDamageInfoArray[0].damage} ~ ${attackDamageInfoArray[attackDamageInfoArray.length - 1].damage}`;
        }

        const revisedAttackInfo: DamageInfo[] = attackDamageInfoArray.length > 0
            ? attackDamageInfoArray
            : [{ damage : 0, times : 1, possibility : 1 }];
        const counterDict = new Map<number, { range: DamageRange | null; possibility: number }>();
        for (const info of revisedAttackInfo) {
            const unitHp = Math.max(calculatorData.defenderData.unitHp - info.damage, 0);
            const normalizedHp = Units_Utils_Common.getNormalizedHp(unitHp);
            const existing = counterDict.get(normalizedHp);
            if (existing) {
                existing.possibility += info.possibility;
                continue;
            }
            const cloned = cloneCalculatorData(calculatorData);
            [cloned.attackerData, cloned.defenderData] = [cloned.defenderData, cloned.attackerData];
            cloned.attackerData.unitHp = unitHp;
            counterDict.set(normalizedHp, {
                range       : getAttackDamageRange(cloned, true),
                possibility : info.possibility,
            });
        }
        for (const [normalizedHp, info] of counterDict) {
            const pctText = `(${Helpers_Text.format("%.2f", info.possibility * 100)}%)`;
            counterTextLines.push(
                info.range == null
                    ? `@${normalizedHp}HP${pctText}: ${Lang_Utils.getText(Lang_TextType.TextType.B0836)}`
                    : `@${normalizedHp}HP${pctText}: ${info.range.minDamage} ~ ${info.range.maxDamage}`,
            );
        }
    }

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0828)}
            icon={<Calculator className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-5xl"
            onClose={handleClose}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <TwButton variant="secondary" size="sm" onClick={handleSwapPlayers}>
                            <ArrowLeftRight className="mr-1 inline h-3.5 w-3.5" />
                            {Lang_Utils.getText(Lang_TextType.TextType.B0835)}
                        </TwButton>
                        {calculatorData && (
                            <TwButton variant="secondary" size="sm" onClick={handleCycleWeather}>
                                <CloudSun className="mr-1 inline h-3.5 w-3.5" />
                                {`${Lang_Utils.getText(Lang_TextType.TextType.Weather)}: ${Lang_Utils.getWeatherName(calculatorData.weatherType, calculatorData.gameConfig) ?? Lang_Constants.UndefinedError}`}
                            </TwButton>
                        )}
                        <TwButton variant="secondary" size="sm" onClick={handleSaveState}>
                            <Save className="mr-1 inline h-3.5 w-3.5" />
                            {Lang_Utils.getText(Lang_TextType.TextType.B0844)}
                        </TwButton>
                        <TwButton variant="secondary" size="sm" onClick={handleLoadState}>
                            <Download className="mr-1 inline h-3.5 w-3.5" />
                            {Lang_Utils.getText(Lang_TextType.TextType.B0845)}
                        </TwButton>
                        <TwButton
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                    getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B1111),
                                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0033),
                                });
                            }}
                        >
                            <HelpCircle className="h-4 w-4" />
                        </TwButton>
                    </div>
                    <TwButton variant="secondary" size="sm" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                </div>
            )}
        >
            {calculatorData && (
                <div className="flex max-h-[66vh] flex-col gap-3 overflow-y-auto pr-1">
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        <PlayerColumn
                            title={Lang_Utils.getText(Lang_TextType.TextType.B0831)}
                            playerIndex={1}
                            war={openData.war}
                            gameConfig={calculatorData.gameConfig}
                            playerData={calculatorData.attackerData}
                            onMutate={mutateAttacker}
                        />
                        <PlayerColumn
                            title={Lang_Utils.getText(Lang_TextType.TextType.B0832)}
                            playerIndex={2}
                            war={openData.war}
                            gameConfig={calculatorData.gameConfig}
                            playerData={calculatorData.defenderData}
                            onMutate={mutateDefender}
                        />
                    </div>

                    <div
                        className="grid grid-cols-1 gap-2 rounded-xl border p-3 sm:grid-cols-2"
                        style={{
                            backgroundColor : "rgba(15, 23, 42, 0.72)",
                            borderColor     : "rgba(56, 189, 248, 0.35)",
                        }}
                    >
                        <div>
                            <div className="text-xs font-semibold" style={{ color : "var(--tw-text-secondary)" }}>
                                {`${Lang_Utils.getText(Lang_TextType.TextType.B0039)}:`}
                            </div>
                            <div className="mt-1 font-mono text-base font-bold" style={{ color : "var(--tw-accent-primary)" }}>
                                {attackDamageText}
                            </div>
                        </div>
                        <div>
                            <div className="text-xs font-semibold" style={{ color : "var(--tw-text-secondary)" }}>
                                {`${Lang_Utils.getText(Lang_TextType.TextType.B0837)}:`}
                            </div>
                            <pre
                                className="mt-1 whitespace-pre-wrap font-mono text-xs font-semibold leading-relaxed"
                                style={{ color : "var(--tw-text-primary)" }}
                            >
                                {counterTextLines.join("\n")}
                            </pre>
                        </div>
                    </div>
                </div>
            )}
        </TwModalFrame>
    );
}
