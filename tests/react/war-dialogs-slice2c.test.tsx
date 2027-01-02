import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    ActionPlanners_Constants,
    AppSessions_LangStore,
    AppSessions_LocalSettingsController,
    AuxiliaryTypes_DamageCalculatorPlayerData,
    AuxiliaryTypes_GridIndex,
    AuxiliaryTypes_MapSize,
    CoSkills_Constants,
    Cos_Constants,
    CustomCounters_Constants,
    DamageCalculators_Constants,
    Geometries_Constants,
    GridMarks_Constants,
    Helpers_ImageSource,
    Helpers_InputGate,
    Lang_CommonText,
    Lang_Constants,
    Lang_TextType,
    LocalData_Storage,
    MultiPlayerWar_Model_MpwModel,
    MultiPlayerWar_Model_MpwProxy,
    MultiPlayerWar_Model_MpwWar,
    NormalMap_Model_NormalMapModel,
    Notifications_Dispatcher,
    Players_Constants,
    ReplayWar_Model_RwModel,
    ReplayWar_Model_RwWar,
    RogueLike_Constants,
    RogueLike_War,
    SingleCustomWars_War,
    SingleFreeWars_War,
    SinglePlayerMode_Model_SpmProxy,
    SinglePlayerWars_LocalGateway,
    SinglePlayerWars_War,
    TileBases_Utils,
    Tiles_Constants_Common,
    Turns_Constants,
    UiBridges_AppUiBridge,
    UiBridges_BoardCameraBridge,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_LegacyRuntime,
    UiBridges_PanelOverrideRegistry,
    Units_Constants,
    Users_Model,
    WarOperations_AutoWarOpManager,
    WarTypes_Constants,
    WatchWar_Model_WwModel,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
    type HalfwayReplayWar_Model_HrwWar,
    type Tiles_Tile,
    type Units_Unit,
} from "../../src/internal.ts";
import { MapSimpleDialogue } from "../../src/proto/schema/CommonProto/Map/MapSimpleDialogue.ts";
import { Info as UnitStatisticsInfo } from "../../src/proto/schema/CommonProto/NetMessage/MsgMpwCommonGetUnitStatistics/Info.ts";
import { GridMarkData } from "../../src/proto/schema/CommonProto/Structure/GridMarkData.ts";
import {
    WAR_DIALOGS_OVERRIDE_PANEL_IDS,
    WAR_DIALOGS_SLICE_ID,
    createWarDialogsController,
} from "../../src/react/bridge/ReactWarDialogsBridge.ts";
import {
    createReactWarUiBridgeController,
    installReactWarUiBridge,
} from "../../src/react/bridge/ReactWarUiBridge.ts";
import {
    cloneCalculatorData,
    computeDamageCalculatorResult,
    createDefaultCalculatorData,
    loadSavedCalculatorState,
    resetSavedCalculatorStateForTest,
    reviseWeaponType,
    saveCalculatorState,
} from "../../src/react/features/warDialogs/damageCalculatorEngine.ts";
import { resetWarDialogSelectedMarkTypeForTest } from "../../src/react/features/warDialogs/WarDialogOverlay.tsx";
import { WarDialogsOverlayHost } from "../../src/react/features/warDialogs/WarDialogsOverlayHost.tsx";
import { WarPresentationOverlayHost } from "../../src/react/features/warHud/WarPresentationOverlayHost.tsx";
import { installWarDialogsSlice } from "../../src/react/shell/warDialogsRegistration.ts";
import { installWarHudSlice } from "../../src/react/shell/warHudRegistration.ts";

function seedSlice2CText(): void {
    for (const value of Object.values(Lang_TextType.TextType)) {
        if (typeof value === "number") {
            const label = `T${value}`;
            Lang_CommonText.CommonText[value] = [label, label, label];
        }
    }
    const entries: Array<[Lang_TextType.TextType, string]> = [
        [Lang_TextType.TextType.A0040, "Loading checkpoint..."],
        [Lang_TextType.TextType.A0140, "Delete save slot?"],
        [Lang_TextType.TextType.A0141, "Save deleted."],
        [Lang_TextType.TextType.A0239, "Wait for current action."],
        [Lang_TextType.TextType.A0290, "Pause duration in ms."],
        [Lang_TextType.TextType.A0785, "Tap to edit counter."],
        [Lang_TextType.TextType.A0929, "No save slot."],
        [Lang_TextType.TextType.A0998, "You can modify the property values by clicking on them."],
        [Lang_TextType.TextType.B0026, "Confirm"],
        [Lang_TextType.TextType.B0055, "Surrender"],
        [Lang_TextType.TextType.B0088, "Loading"],
        [Lang_TextType.TextType.B0154, "Cancel"],
        [Lang_TextType.TextType.B0155, "Advanced"],
        [Lang_TextType.TextType.B0156, "Sync"],
        [Lang_TextType.TextType.B0163, "Designer"],
        [Lang_TextType.TextType.B0191, "Turn "],
        [Lang_TextType.TextType.B0204, "Close"],
        [Lang_TextType.TextType.B0223, "War Info"],
        [Lang_TextType.TextType.B0225, "Map"],
        [Lang_TextType.TextType.B0278, "Empty"],
        [Lang_TextType.TextType.B0334, "Base Damage Chart"],
        [Lang_TextType.TextType.B0351, "Move Cost"],
        [Lang_TextType.TextType.B0363, "Map Rating"],
        [Lang_TextType.TextType.B0423, "Details"],
        [Lang_TextType.TextType.B0469, "Event Dialogues"],
        [Lang_TextType.TextType.B0567, "Reset"],
        [Lang_TextType.TextType.B0609, "Override Skin"],
        [Lang_TextType.TextType.B0616, "Op "],
        [Lang_TextType.TextType.B0690, "Vote Draw"],
        [Lang_TextType.TextType.B0694, "Attack"],
        [Lang_TextType.TextType.B0695, "Defense"],
        [Lang_TextType.TextType.B0712, "Replay Progress"],
        [Lang_TextType.TextType.B0828, "Damage Calculator"],
        [Lang_TextType.TextType.B0831, "Attacker"],
        [Lang_TextType.TextType.B0832, "Defender"],
        [Lang_TextType.TextType.B0841, "Respond Draw"],
        [Lang_TextType.TextType.B0846, "Pause Time"],
        [Lang_TextType.TextType.B1098, "Dialogues"],
        [Lang_TextType.TextType.B1143, "Custom Counters"],
        [Lang_TextType.TextType.B1214, "Objectives"],
        [Lang_TextType.TextType.B1217, "Main"],
        [Lang_TextType.TextType.B1220, "Sub"],
        [Lang_TextType.TextType.B1282, "Terrain"],
        [Lang_TextType.TextType.B1285, "Free Mode"],
        [Lang_TextType.TextType.B1292, "Operations"],
        [Lang_TextType.TextType.B1337, "Turn Start Popup"],
        [Lang_TextType.TextType.B1450, "Score"],
        [Lang_TextType.TextType.B1482, "Board Transform"],
        [Lang_TextType.TextType.B1483, "Flip H"],
        [Lang_TextType.TextType.B1484, "Flip V"],
        [Lang_TextType.TextType.B1485, "Rotate"],
        [Lang_TextType.TextType.ConfirmSkipInBattleTalentDraw, "Skip talent draw?"],
        [Lang_TextType.TextType.FormatConfirmSkipInBattleTalentDrawWithScore, "Skip for +%s score?"],
        [Lang_TextType.TextType.FormatPendingDrawTickets, "Pending: %s"],
        [Lang_TextType.TextType.HelpInBattleTalentDraw, "Choose one talent."],
        [Lang_TextType.TextType.InBattleTalentDraw, "Talent Draw"],
        [Lang_TextType.TextType.OperationSucceeded, "Succeeded"],
        [Lang_TextType.TextType.RlwOwnedTalents, "Owned Talents"],
        [Lang_TextType.TextType.RlwSkip, "Skip"],
        [Lang_TextType.TextType.Turns, "Turns"],
        [Lang_TextType.TextType.YouCanNotDoThisRightNow, "Cannot do this right now."],
        [Lang_TextType.TextType.B0829, "Save"],
        [Lang_TextType.TextType.B0830, "Load"],
        [Lang_TextType.TextType.B0070, "Delete"],
        [Lang_TextType.TextType.B0266, "Unit List"],
        [Lang_TextType.TextType.B0267, "Tile Stats"],
        [Lang_TextType.TextType.B0899, "Mark Grid"],
        [Lang_TextType.TextType.B0900, "Unmark"],
        [Lang_TextType.TextType.B0901, "Mark"],
        [Lang_TextType.TextType.B0902, "Batch Mark"],
        [Lang_TextType.TextType.B0903, "Batch Unmark"],
        [Lang_TextType.TextType.B1261, "Apply Show"],
        [Lang_TextType.TextType.B0080, "Settings"],
        [Lang_TextType.TextType.B0099, "Lobby"],
        [Lang_TextType.TextType.B0110, "My Wars"],
        [Lang_TextType.TextType.B0118, "Replay List"],
        [Lang_TextType.TextType.B0120, "Ongoing Wars"],
        [Lang_TextType.TextType.B0198, "Spectate"],
        [Lang_TextType.TextType.B0228, "Edit Map"],
        [Lang_TextType.TextType.B0366, "Favorite"],
        [Lang_TextType.TextType.B0367, "Unfavorite"],
        [Lang_TextType.TextType.B0560, "Settings"],
        [Lang_TextType.TextType.B0737, "Unit Opacity"],
        [Lang_TextType.TextType.B0850, "Camp"],
    ];
    for (const [textType, text] of entries) {
        Lang_CommonText.CommonText[textType] = [text, text, text];
    }
}

function setViewport(width: number, height: number): void {
    Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
    window.dispatchEvent(new Event("resize"));
}

function createFakeGameConfig(): GameConfigs_GameConfig.GameConfig {
    const defaultTileBase = TileBases_Utils.getDefaultTileBaseType();
    const defaultTileType = 1;
    const secondaryTileType = 2;
    const unitCfg = (unitType: number) => ({
        getUnitType: () => unitType,
        getNameTextId: () => unitType,
        getProductionCost: () => (unitType === 1 ? 1000 : 7000),
        getMaxHp: () => Units_Constants.Hp.MaxHp,
        getMovement: () => 3,
        getMoveType: () => 1,
        getVisionRange: () => 2,
        getMaxFuel: () => 99,
        getFuelConsumptionPerTurn: () => 0,
        getPrimaryWeaponMaxAmmo: () => (unitType === 2 ? 9 : 0),
        getPrimaryWeaponMinAttackRange: () => (unitType === 2 ? 1 : null),
        getPrimaryWeaponMaxAttackRange: () => (unitType === 2 ? 1 : null),
        getPrimaryWeaponBaseDamage: (armorType: number) => (unitType === 2 && armorType >= 0 ? 55 : null),
        getSecondaryWeaponBaseDamage: (armorType: number) => (armorType >= 0 ? (unitType === 1 ? 55 : 15) : null),
        getArmorType: () => 1,
        getArmorTypeId: () => 1,
        getCanAttackAfterMove: () => true,
        getCanAttackAfterMoving: () => true,
        getCanCounterAttack: () => true,
        getMinAttackRange: () => 1,
        getMaxAttackRange: () => 1,
        getUnitCategory: () => 1,
        getUnitCategoryId: () => 1,
        getMoveTypeId: () => 1,
        getMaxPromotion: () => 0,
        getEnergyPerNormalizedHp: () => 0,
        getBuildMaterial: () => 0,
        getMaxBuildMaterial: () => null,
        getProduceMaterial: () => 0,
        getMaxProduceMaterial: () => null,
        getLoadUnitCategoryId: () => null,
        getMaxLoadUnitsCount: () => 0,
        getLoadableUnitCategory: () => null,
        getIsCapturer: () => unitType === 1,
        getIsDiving: () => false,
        getIsSubmersible: () => false,
        getHasFlare: () => false,
        getFlareMaxAmmo: () => null,
        getFlareMaxRange: () => 0,
        getIsGroundRepair: () => false,
        getIsAirRepair: () => false,
        getIsNavalRepair: () => false,
        getCanSupply: () => false,
        getCanBuild: () => false,
        getCanProduce: () => false,
        getIsStealth: () => false,
        getCanJoin: () => true,
    });

    const tileCfg = (tileType: number) => ({
        getTileType: () => tileType,
        getBaseType: () => defaultTileBase,
        getToTileBaseTypeId: () => defaultTileBase,
        getObjectType: () => Tiles_Constants_Common.ObjectTypeId.Empty,
        getToTileObjectTypeId: () => (tileType === secondaryTileType ? Tiles_Constants_Common.ObjectTypeId.City : Tiles_Constants_Common.ObjectTypeId.Empty),
        getDefenseAmount: () => (tileType === secondaryTileType ? 3 : 1),
        getMoveCostByMoveType: () => 1,
        getMaxHp: () => null,
        getIncomePerTurn: () => 0,
        getVisionRange: () => 0,
        getVisionBonusForUnit: () => 0,
        getArmorType: () => null,
        getHideUnitCategory: () => null,
        getRepairUnitCategory: () => null,
        getSupplyUnitCategory: () => null,
        getProduceUnitCategory: () => null,
        getLoadUnitCategory: () => null,
        getIsCapturable: () => false,
        getIsRepairable: () => false,
        getIsDestructible: () => false,
        getIsHq: () => false,
        getCanHideUnits: () => false,
        getGlobalDefenseBonus: () => 0,
        getGlobalOffenseBonus: () => 0,
        getGlobalAttackBonus: () => 0,
        getCommandTower: () => false,
        getMaxUnitCountBonus: () => 0,
        getIsAlwaysShowOwner: () => false,
        getIsCustomizableBuilding: () => false,
        getDefenseUnitTypeArray: () => [],
        getDefenseUnitCategoryId: () => null,
        getBlockEnemyUnitCategoryId: () => null,
        getCoBoardUnitCategoryId: () => null,
        getHideUnitCategoryId: () => null,
        getMapWeaponTypeId: () => null,
        getProduceUnitCategoryId: () => null,
        getRepairUnitCategoryId: () => null,
        getNameTextId: () => tileType,
    });

    const emptyCoCfg = {
        getCoId: () => Cos_Constants.CoId.Empty,
        getImage: () => 0,
        getName: () => "No CO",
        getTier: () => 0,
        getZoneRadius: () => 0,
        getZoneExpansionEnergyList: () => [],
        getSkillIdListByType: () => [],
        getPassiveSkillIds: () => [],
        getPowerSkillIds: () => [],
        getSuperPowerSkillIds: () => [],
        getMaxEnergy: () => 0,
        getPowerEnergyList: () => [],
    };

    const talentCfg = (talentId: number) => ({
        getTalentId: () => talentId,
        getRarity: () => (talentId === 101 ? RogueLike_Constants.RarityId.Legendary : RogueLike_Constants.RarityId.Rare),
        getNameTextId: () => talentId,
        getDescTextId: () => talentId,
        getMaxStackCount: () => 3,
        getAdditionalPassiveSkillIdList: () => [],
        getAdditionalCopSkillIdList: () => [],
        getAdditionalScopSkillIdList: () => [],
        getNameTextArray: () => [{ languageType: Lang_Constants.LanguageType.English, text: `Talent ${talentId}` }],
        getDescTextArray: () => [{ languageType: Lang_Constants.LanguageType.English, text: `Effect ${talentId}` }],
        getIcon: () => talentId,
    });

    return {
        getFirstUnitType: () => 1,
        getAllUnitTypeArray: () => [1, 2],
        getAllTileTypeArray: () => [defaultTileType, secondaryTileType],
        getAllTileTypeArraySortedByWeight: () => [defaultTileType, secondaryTileType],
        getTileObjectTypeByTileType: (tileType: number) => (
            tileType === secondaryTileType
                ? Tiles_Constants_Common.ObjectTypeId.City
                : Tiles_Constants_Common.ObjectTypeId.Empty
        ),
        getDamageChartCfgs: (unitType: number) => ({
            1: {
                [Units_Constants.WeaponTypeId.Primary]: { getDamage: () => (unitType === 2 ? 55 : null) },
                [Units_Constants.WeaponTypeId.Secondary]: { getDamage: () => (unitType === 1 ? 55 : 15) },
            },
        }),
        checkHasSecondaryWeapon: () => true,
        getUnitPromotionAttackBonus: () => 0,
        getUnitPromotionDefenseBonus: () => 0,
        getUnitMaxPromotion: () => 3,
        checkIsUnitTypeInCategory: () => true,
        getAllWeatherTypeArray: () => [1],
        getDefaultWeatherType: () => 1,
        getAllCoIdArray: () => [Cos_Constants.CoId.Empty],
        getAllCoBasicCfgArray: () => [emptyCoCfg],
        getAllEnabledCoArray: () => [emptyCoCfg],
        getCoBasicCfg: () => emptyCoCfg,
        getCoSkillCfg: () => null,
        getCoNameAndTierText: (coId: number) => `CO#${coId}`,
        getCoName: (coId: number) => `CO#${coId}`,
        getCoZoneRadius: () => 0,
        getUnitTemplateCfg: (unitType: number) => unitCfg(unitType),
        getUnitName: (unitType: number) => (unitType === 1 ? "Infantry" : "Tank"),
        getUnitTypeArrayByCategory: () => [1, 2],
        getTileTemplateCfg: (tileType: number) => tileCfg(tileType),
        getTileTemplateCfgByType: (tileType: number) => tileCfg(tileType),
        getTileType: () => defaultTileType,
        getTileName: (tileType: number) => (tileType === secondaryTileType ? "City" : "Plain"),
        getMoveTypeCfg: () => ({ getNameTextId: () => 1 }),
        getUnitCategoryCfg: () => ({ getNameTextId: () => 1 }),
        getTileTypeArrayForDamageChart: () => [],
        getTileTypeArrayForTileChart: () => [defaultTileType, secondaryTileType],
        getMoveCostCfg: () => ({ 1: { getCost: () => 1 } }),
        getWeatherCfg: () => ({
            getWeatherType: () => 1,
            getNameTextId: () => 1,
            getName: () => "Clear",
            getOffenseBonus: () => 0,
            getDefenseBonus: () => 0,
            getMoveCostModifier: () => 0,
            getFuelCostModifier: () => 0,
            getVisionRangeModifier: () => 0,
        }),
        getWeatherName: () => "Clear",
        getSystemCfg: () => ({
            getDefaultLuckUpperLimit: () => 9,
            getEnergyGrowthMultiplierForDamage: () => 1,
            getEnergyGrowthMultiplierForValue: () => 1,
            getDamageFormulaTypeId: () => DamageCalculators_Constants.DamageFormulaTypeId.Dor,
        }),
        getPlayerRankCfg: () => null,
        getRogueLikeTalentCfg: (talentId: number) => talentCfg(talentId),
        getAllBuffTypeIdArray: () => [],
        getBuffCfg: () => null,
        getTextArray: (textId: number) => [`T${textId}`],
    } as unknown as GameConfigs_GameConfig.GameConfig;
}

function createFakeUnit(overrides?: {
    unitId?: number;
    playerIndex?: number;
    unitType?: number;
    gridX?: number;
    gridY?: number;
    hp?: number;
    war?: BaseWar_Model_War.War;
    gcData?: GameConfigs_GameConfig.GameConfig;
}) {
    const unitId = overrides?.unitId ?? 1;
    const playerIndex = overrides?.playerIndex ?? 1;
    const unitType = overrides?.unitType ?? 1;
    const gridIndex = new AuxiliaryTypes_GridIndex.GridIndex(overrides?.gridX ?? 1, overrides?.gridY ?? 2);
    const gcData = overrides?.gcData ?? createFakeGameConfig();
    const hp = overrides?.hp ?? 100;

    return {
        getUnitId: () => unitId,
        getUnitTypeId: () => unitType,
        getPlayerIndex: () => playerIndex,
        getTeamIndex: () => playerIndex,
        getGridIndex: () => gridIndex,
        getGridX: () => gridIndex.x,
        getGridY: () => gridIndex.y,
        getCurrentHp: () => hp,
        getNormalizedCurrentHp: () => Math.ceil(hp / 10),
        getMaxHp: () => 100,
        getCurrentFuel: () => 99,
        getMaxFuel: () => 99,
        getCurrentAmmo: () => (unitType === 2 ? 9 : 0),
        getMaxAmmo: () => (unitType === 2 ? 9 : 0),
        getCurrentBuildMaterial: () => 0,
        getCurrentProduceMaterial: () => 0,
        getCurrentPromotion: () => 0,
        getMaxPromotion: () => 0,
        getCurrentMoveRange: () => 3,
        getFinalMoveRange: () => 3,
        getFinalVisionRange: () => 2,
        getPrimaryWeaponCurrentAmmo: () => (unitType === 2 ? 9 : 0),
        getPrimaryWeaponMaxAmmo: () => (unitType === 2 ? 9 : 0),
        getPrimaryWeaponBaseDamage: () => null,
        getSecondaryWeaponBaseDamage: () => 55,
        getProductionFinalCost: () => (unitType === 1 ? 1000 : 7000),
        getActionState: () => Units_Constants.ActionStateId.Idle,
        getHasLoadedCo: () => false,
        getIsDiving: () => false,
        getIsCapturingTile: () => false,
        getIsBuildingTile: () => false,
        getLoadedUnitsCount: () => 0,
        getLoaderUnitId: () => null,
        getUnitAndTileSkinId: () => playerIndex,
        getSkinId: () => playerIndex,
        getWar: () => overrides?.war ?? null,
        getGameConfig: () => gcData,
        getGcData: () => gcData,
        getPlayer: () => ({
            getPlayerIndex: () => playerIndex,
            getTeamIndex: () => playerIndex,
            getUserId: () => 1000 + playerIndex,
            getCoId: () => Cos_Constants.CoId.Empty,
            getUnitAndTileSkinId: () => playerIndex,
            getAliveState: () => Players_Constants.AliveStateId.Alive,
            getFund: () => 5000,
            getUnitCostModifier: () => 1,
            getUnitCostOffset: () => 0,
        }),
        getBuffList: () => [],
        getArmorType: () => 1,
        getMoveType: () => 1,
        getMoveTypeId: () => 1,
        getCustomNameArray: () => [],
        getCustomName: () => null,
        getCustomNameId: () => null,
        getUnitTagId: () => null,
        getTagIdArray: () => [],
        getTag: () => null,
        getIsHpVisible: () => true,
        getIsCoOnboard: () => false,
        getNormalizedMaxHp: () => 10,
        getDamageToUnit: () => 55,
        getDamageRange: () => null,
        getBaseDamage: () => 55,
        getTemplateCfg: () => gcData.getUnitTemplateCfg(unitType),
        checkHasPrimaryWeapon: () => unitType === 2,
        checkHasSecondaryWeapon: () => true,
        checkIsDiver: () => false,
        getMinAttackRange: () => 1,
        getMaxAttackRange: () => 1,
        getFinalMaxAttackRange: () => 1,
        getFinalCanAttackAfterMoving: () => true,
        getFuelConsumptionPerTurn: () => 0,
        getFlareCurrentAmmo: () => null,
        getFlareMaxAmmo: () => null,
        getMaxBuildMaterial: () => null,
        getMaxProduceMaterial: () => null,
        getProduceUnitTypeId: () => null,
        getLoaderUnit: () => null,
        getLoadUnitCategoryId: () => null,
        getAiMode: () => null,
        getAiWeightedDestination: () => null,
        getForbiddenGroupedLocationIdArray: () => [],
        getVisionInfo: () => null,
    } as unknown as Units_Unit.Unit;
}

function createFakeTile(overrides?: {
    gridX?: number;
    gridY?: number;
    tileType?: number;
    playerIndex?: number;
    war?: BaseWar_Model_War.War;
    gcData?: GameConfigs_GameConfig.GameConfig;
}) {
    const gridIndex = new AuxiliaryTypes_GridIndex.GridIndex(overrides?.gridX ?? 1, overrides?.gridY ?? 2);
    const tileType = overrides?.tileType ?? 1;
    const playerIndex = overrides?.playerIndex ?? 0;
    const gcData = overrides?.gcData ?? createFakeGameConfig();
    return {
        getGridIndex: () => gridIndex,
        getGridX: () => gridIndex.x,
        getGridY: () => gridIndex.y,
        getTileType: () => tileType,
        getTileTypeId: () => tileType,
        getBaseTypeId: () => TileBases_Utils.getDefaultTileBaseType(),
        getBaseShapeId: () => 0,
        getObjectTypeId: () => (tileType === 2 ? Tiles_Constants_Common.ObjectTypeId.City : Tiles_Constants_Common.ObjectTypeId.Empty),
        getObjectShapeId: () => 0,
        getDecorationTypeId: () => null,
        getDecorationShapeId: () => null,
        getTileBaseType: () => TileBases_Utils.getDefaultTileBaseType(),
        getTileObjectType: () => Tiles_Constants_Common.ObjectTypeId.Empty,
        getPlayerIndex: () => playerIndex,
        getTeamIndex: () => playerIndex,
        getSkinId: () => playerIndex,
        getCurrentHp: () => null,
        getMaxHp: () => null,
        getCurrentCapturePoint: () => null,
        getMaxCapturePoint: () => null,
        getCurrentBuildPoint: () => null,
        getMaxBuildPoint: () => null,
        getDefenseAmount: () => (tileType === 2 ? 3 : 1),
        getDefenseUnitTypeArray: () => [],
        getHideUnitTypeArray: () => [],
        getRepairUnitTypeArray: () => [],
        getRepairNormalizedHp: () => 0,
        getBlockEnemyUnitTypeArray: () => [],
        getCoBoardUnitTypeArray: () => [],
        getRegularProducibleUnitTypeArray: () => [],
        getGroupedLocationIdArray: () => [],
        getIncomePerTurn: () => 0,
        getIncomeForPlayer: () => 0,
        getGlobalAttackBonus: () => 0,
        getGlobalDefenseBonus: () => 0,
        getCfgVisionRange: () => 0,
        getIsVisionEnabledForAllPlayers: () => false,
        getIsDefeatedOnCapture: () => false,
        getIsCustomizableBuilding: () => false,
        getFinalCannonData: () => null,
        getFinalCrystalData: () => null,
        getFinalLaserTurretData: () => null,
        getBuffList: () => [],
        getUnfixedBuffList: () => [],
        getCustomNameArray: () => [],
        getCustomName: () => null,
        getCustomNameId: () => null,
        getCustomBuildingData: () => null,
        getTemplateCfg: () => gcData.getTileTemplateCfg(tileType),
        getWar: () => overrides?.war ?? null,
        getGameConfig: () => gcData,
        getIsHighlighted: () => false,
        checkIsUnitHider: () => false,
        checkIsCustomMapWeapon: () => false,
        getPlayer: () => ({
            getPlayerIndex: () => playerIndex,
            getTeamIndex: () => playerIndex,
            getUnitAndTileSkinId: () => playerIndex,
        }),
        getMoveCostByMoveType: () => 1,
        getTileBaseShapeId: () => 0,
        getTileObjectShapeId: () => 0,
        getDecoratorType: () => null,
        getDecoratorShapeId: () => null,
        getTileVisibility: () => 0,
        getIsFoggy: () => false,
        getObjectId: () => 0,
        getBaseId: () => 0,
        checkIsTileVisibleToTeam: () => true,
    } as unknown as Tiles_Tile.Tile;
}

function createBaseMockWar(overrides?: {
    warType?: WarTypes_Constants.WarTypeId;
    warId?: number;
    replayId?: number;
    normalMapId?: number | null;
    isExecutingAction?: boolean;
    hasOngoingDrawVote?: boolean;
    hasTaskObjectives?: boolean;
    hasDialogues?: boolean;
    hasActiveTalentDraw?: boolean;
    isFog?: boolean;
    playersCount?: number;
    gcData?: GameConfigs_GameConfig.GameConfig;
}) {
    const gcData = overrides?.gcData ?? createFakeGameConfig();
    const isExecutingAction = overrides?.isExecutingAction ?? false;
    const isFog = overrides?.isFog ?? false;
    const playersCount = overrides?.playersCount ?? 2;
    const unit1 = createFakeUnit({ unitId: 11, playerIndex: 1, unitType: 1, gridX: 1, gridY: 1, gcData });
    const unit2 = createFakeUnit({ unitId: 12, playerIndex: 1, unitType: 2, gridX: 2, gridY: 1, gcData });
    const unit3 = createFakeUnit({ unitId: 21, playerIndex: 2, unitType: 1, gridX: 3, gridY: 2, gcData });
    const tile1 = createFakeTile({ gridX: 1, gridY: 1, tileType: 1, playerIndex: 1, gcData });
    const tile2 = createFakeTile({ gridX: 2, gridY: 1, tileType: 2, playerIndex: 2, gcData });
    const gridMarkData = new GridMarkData();
    const customCounters = new Map<number, number>([[CustomCounters_Constants.Constants.MinId, 5]]);
    const simpleDialogue = MapSimpleDialogue.fromJson({
        dialogueId: 7,
        dialogueNameArray: [{ languageType: Lang_Constants.LanguageType.English, text: "Intro Note" }],
        dataArray: [
            {
                dataForAside: {
                    side: 1,
                    textArray: [{ languageType: Lang_Constants.LanguageType.English, text: "Hello commander" }],
                },
            },
        ],
    });
    const setIsViewingWarInfo = vi.fn();
    const generateAndRunAutoOps = vi.fn();
    const loadCheckpoint = vi.fn(async () => undefined);
    const player1 = {
        getPlayerIndex: () => 1,
        getTeamIndex: () => 1,
        getUserId: () => 1001,
        getNickname: () => "Alice",
        getAliveState: () => Players_Constants.AliveStateId.Alive,
        getCoId: () => Cos_Constants.CoId.Empty,
        getCoCurrentEnergy: () => 0,
        getCoMaxEnergy: () => 0,
        getCoUsingSkillType: () => CoSkills_Constants.SkillTypeId.Passive,
        getCoIsDestroyedInTurn: () => false,
        getCoZoneRadius: () => 0,
        getFund: () => 5000,
        getUnitAndTileSkinId: () => 1,
        getHiddenGridMarkTypeIdList: () => [] as number[],
        getGridMarkList: () => [] as GridMarkData["gridIdAndMarkTypeId"],
        getMarkTypeId: () => null as number | null,
        getActiveTalentDraw: () => (overrides?.hasActiveTalentDraw ? { getOfferArray: () => [101, 102] } : null),
        getOwnedTalentArray: () => [{ getTalentId: () => 103, getCount: () => 1 }],
        getPendingTalentDrawTicketArray: () => (overrides?.hasActiveTalentDraw ? [1, 2] : []),
        getAdditionalPassiveSkillIdList: () => [],
        getAdditionalCopSkillIdList: () => [],
        getAdditionalScopSkillIdList: () => [],
        getRestTimeToBoot: () => 3600,
        getIsRequestingDraw: () => false,
        getUnitCostModifier: () => 1,
        getUnitCostOffset: () => 0,
        getWatchOngoingSrcUserIdArray: () => [],
    };
    const player2 = {
        ...player1,
        getPlayerIndex: () => 2,
        getTeamIndex: () => 2,
        getUserId: () => 1002,
        getNickname: () => "Bob",
        getFund: () => 7500,
        getUnitAndTileSkinId: () => 2,
        getActiveTalentDraw: () => null,
        getOwnedTalentArray: () => [],
        getPendingTalentDrawTicketArray: () => [],
    };
    const players = [player1, player2].slice(0, playersCount);
    for (let idx = 3; idx <= playersCount; ++idx) {
        players.push({
            ...player1,
            getPlayerIndex: () => idx,
            getTeamIndex: () => idx,
            getUserId: () => 1000 + idx,
            getNickname: () => `Player${idx}`,
            getFund: () => idx * 1000,
            getUnitAndTileSkinId: () => idx,
            getActiveTalentDraw: () => null,
            getOwnedTalentArray: () => [],
            getPendingTalentDrawTicketArray: () => [],
        });
    }
    const playerRule = (idx: number) => ({
        getPlayerIndex: () => idx,
        getTeamIndex: () => idx,
        getBannedCoCategoryIdArray: () => [],
        getBannedUnitTypeArray: () => [],
        getInitialFund: () => 0,
        getIncomeMultiplier: () => 100,
        getMaxUnitsCount: () => null,
        getEnergyAddPctOnCoBoard: () => 100,
        getEnergyLossPctOnCoDie: () => 100,
        getEnergyGrowthMultiplier: () => 100,
        getCanActivateCoSkill: () => true,
        getCanCoBoard: () => true,
        getCanUnitJoin: () => true,
        getMoveRangeModifier: () => 0,
        getUnitVisionRangeModifier: () => 0,
        getTileVisionRangeModifier: () => 0,
        getAttackPowerModifier: () => 0,
        getDefenseModifier: () => 0,
        getLuckLowerLimit: () => 0,
        getLuckUpperLimit: () => 9,
    });
    const warRule = {
        getMapSimpleDialogueArray: () => (overrides?.hasDialogues ? [simpleDialogue] : []),
        getTaskObjectiveFullData: () => (overrides?.hasTaskObjectives ? {
            getTaskObjectiveArray: () => [{
                getObjectiveId: () => 1,
                getIsMain: () => true,
                getMaxProgress: () => 3,
                getDesc: () => [{
                    getLanguageType: () => Lang_Constants.LanguageType.English,
                    getText: () => "Capture cities",
                }],
            }],
        } : null),
        getWarRuleCommonData: () => ({
            getPlayerRuleList: () => players.map((_, i) => playerRule(i + 1)),
            getPlayerRule: (idx: number) => playerRule(idx),
            getHasFogByDefault: () => isFog,
        }),
    };
    const warEventManager = {
        checkIsCustomCounterRelevant: () => true,
        getCustomCounter: (id: number) => customCounters.get(id) ?? 0,
        setCustomCounter: (id: number, value: number) => {
            customCounters.set(id, value);
        },
        getWarEventFullData: () => ({
            getCustomCounterNameArray: () => [
                { getId: () => CustomCounters_Constants.Constants.MinId, getName: () => "Kills" },
            ],
        }),
        getCalledDialogueActionIdArray: () => [],
        handleEscapeText: (text: string) => text,
        getWarEventAction: () => {
            throw new Error("Unexpected getWarEventAction");
        },
    };
    const war = {
        getIsRunning: () => true,
        getIsExecutingAction: () => isExecutingAction,
        getWarType: () => overrides?.warType ?? WarTypes_Constants.WarTypeId.McwStd,
        getWarId: () => overrides?.warId ?? 42,
        getReplayId: () => overrides?.replayId ?? 88,
        getNormalMapId: () => (overrides?.normalMapId === undefined ? 10 : overrides.normalMapId),
        getGcData: () => gcData,
        getPlayerIndexInTurn: () => 1,
        getPlayerInTurn: () => player1,
        getPlayerLoggedIn: () => player1,
        getPlayer: (idx: number) => players[idx - 1] ?? player1,
        getPlayerManager: () => ({
            getAllPlayers: () => new Map(players.map((p, i) => [i + 1, p])),
            getAlivePlayerIndexes: () => players.map((_, i) => i + 1),
            getWatcherTeamIndexesForSelf: () => new Set([1]),
            getPlayerIndexesForTeam: (teamIdx: number) => [teamIdx],
            getTotalPlayersCount: () => playersCount,
            getAliveWatcherTeamIndexesForSelf: () => new Set([1]),
            checkIsPlayerVisibleToSelf: () => !isFog,
        }),
        getPlayersCountUnneutral: () => playersCount,
        getCanCheat: () => false,
        getBootRestTime: () => null,
        getSettingsBootTimerParams: () => [],
        getWarStatisticsManager: () => ({ getPlayerStatistics: () => null }),
        getCommonSettingManager: () => ({
            getInstanceWarRule: () => warRule,
            getTurnsLimit: () => 50,
            getWarOperationsLimit: () => 1000,
            getSettingsForCommon: () => ({
                getInstanceWarRule: () => warRule,
            }),
            getHasFogByDefault: () => isFog,
        }),
        getInstanceWarRule: () => warRule,
        getFogMap: () => ({
            checkHasFogCurrently: () => isFog,
            checkHasFogByDefault: () => isFog,
            getVisibilityMapFromPathsForTeams: () => Array.from({ length: 5 }, () => Array<number>(5).fill(0)),
            getVisibilityMapFromTilesForTeams: () => Array.from({ length: 5 }, () => Array<number>(5).fill(0)),
            getVisibilityMapFromUnitsForTeams: () => Array.from({ length: 5 }, () => Array<number>(5).fill(0)),
        }),
        getTileMap: () => ({
            getMapSize: () => new AuxiliaryTypes_MapSize.MapSize(5, 5),
            getTile: (gi: { x: number; y: number }) => (gi.x === 2 ? tile2 : tile1),
            getAllTiles: () => [tile1, tile2],
            getTilesCount: (tileType: number, playerIndex: number) => (
                tileType === 1 && playerIndex === 1 ? 3 : tileType === 2 && playerIndex === 2 ? 2 : 0
            ),
            getTilesCountForPlayer: () => 2,
            getAllTilesCount: () => 25,
            getTotalIncomeForPlayer: () => 3000,
        }),
        getUnitMap: () => ({
            getMapSize: () => new AuxiliaryTypes_MapSize.MapSize(5, 5),
            getAllUnits: () => [unit1, unit2, unit3],
            getAllUnitsOnMap: () => [unit1, unit2, unit3],
            getUnitById: (id: number) => [unit1, unit2, unit3].find(u => u.getUnitId() === id) ?? null,
            getUnitOnMap: (gi: { x: number; y: number }) => (
                [unit1, unit2, unit3].find(u => u.getGridX() === gi.x && u.getGridY() === gi.y) ?? null
            ),
            getAllUnitsForPlayer: (idx: number) => [unit1, unit2, unit3].filter(u => u.getPlayerIndex() === idx),
            getUnitsCountForPlayer: (idx: number) => [unit1, unit2, unit3].filter(u => u.getPlayerIndex() === idx).length,
            countAllUnitsForPlayer: (idx: number) => [unit1, unit2, unit3].filter(u => u.getPlayerIndex() === idx).length,
            countUnitsOnMapForPlayer: (idx: number) => [unit1, unit2, unit3].filter(u => u.getPlayerIndex() === idx).length,
            getUnitsLoadedByLoader: () => [],
        }),
        checkIsHumanInTurn: () => true,
        getTurnManager: () => ({
            getTurnIndex: () => 3,
            getPhaseCode: () => Turns_Constants.PhaseCode.Main,
        }),
        getExecutedOperationManager: () => ({
            getExecutedOperationsCount: () => 27,
        }),
        getWeatherManager: () => ({
            getCurrentWeatherType: () => 1,
        }),
        getDrawVoteManager: () => ({
            checkHasOngoingVote: () => overrides?.hasOngoingDrawVote ?? false,
        }),
        getActionPlanner: () => ({
            checkIsStateRequesting: () => false,
            getStateId: () => ActionPlanners_Constants.StateId.Idle,
            cancelCurrentState: vi.fn(),
            setStateIdle: vi.fn(),
            setStateDeleteUnit: vi.fn(),
        }),
        getCursor: () => ({
            getGridIndex: () => new AuxiliaryTypes_GridIndex.GridIndex(1, 1),
            setGridIndex: vi.fn(),
        }),
        getWarEventManager: () => warEventManager,
        getGridMarkData: () => gridMarkData,
        getSaveSlotIndex: () => 0,
        getSaveSlotExtraData: () => ({
            createIfNotExistsGridMarkData: () => gridMarkData,
            getGridMarkData: () => gridMarkData,
            getMpwWarId: () => null,
            getOverridingSkinIdArray: () => [],
        }),
        getBootTimerParams: () => [],
        getIsEnded: () => false,
        getNextOperationId: () => 15,
        getAllCheckpointInfoArray: () => [
            { turnIndex: 1, playerIndex: 1, nextOperationId: 0 },
            { turnIndex: 2, playerIndex: 2, nextOperationId: 12 },
            { turnIndex: 3, playerIndex: 1, nextOperationId: 25 },
        ],
        loadCheckpoint,
        setIsViewingWarInfo,
        generateAndRunAutoOps,
        calculateTotalScore: () => 450,
        getTaskObjectiveManager: () => ({
            getStateArray: () => (overrides?.hasTaskObjectives ? [{
                getObjectiveId: () => 1,
                getIsHidden: () => false,
                getCurrentProgress: () => 1,
            }] : []),
        }),
    };
    const typedWar = war as unknown as BaseWar_Model_War.War;
    Object.assign(unit1, { getWar: () => typedWar });
    Object.assign(unit2, { getWar: () => typedWar });
    Object.assign(unit3, { getWar: () => typedWar });
    Object.assign(tile1, { getWar: () => typedWar });
    Object.assign(tile2, { getWar: () => typedWar });
    return {
        war: typedWar,
        gcData,
        unit1,
        unit2,
        unit3,
        tile1,
        tile2,
        simpleDialogue,
        setIsViewingWarInfo,
        generateAndRunAutoOps,
        loadCheckpoint,
    };
}

describe("Slice 2C: warDialogs", () => {
    beforeEach(() => {
        seedSlice2CText();
        AppSessions_LangStore.setLanguageType(Lang_Constants.LanguageType.English);
        UiBridges_PanelOverrideRegistry.setDisabledSlices([]);
        UiBridges_CanvasSurfaceBridge.setActiveLegacyModalPanelIds([]);
        resetSavedCalculatorStateForTest();
        resetWarDialogSelectedMarkTypeForTest();
        setViewport(1440, 900);
        vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(undefined);
        vi.spyOn(UiBridges_LegacyRuntime, "closeLegacyPanel").mockResolvedValue(undefined);
        vi.spyOn(Helpers_ImageSource, "getGridMark").mockImplementation(id => `gridMark_${id}`);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        UiBridges_PanelOverrideRegistry.setDisabledSlices([]);
        UiBridges_CanvasSurfaceBridge.setActiveLegacyModalPanelIds([]);
    });

    it("registers all 24 panel overrides under warDialogs and supports hot rollback", () => {
        const controller = createWarDialogsController();
        const uninstall = installWarDialogsSlice(controller);
        const mock = createBaseMockWar();
        render(<WarDialogsOverlayHost controller={controller} />);

        expect(WAR_DIALOGS_OVERRIDE_PANEL_IDS).toHaveLength(24);
        for (const panelId of WAR_DIALOGS_OVERRIDE_PANEL_IDS) {
            expect(UiBridges_PanelOverrideRegistry.hasOverride(panelId)).toBe(true);
        }

        const override = UiBridges_PanelOverrideRegistry.getOverride("BwBoardTransformPanel");
        expect(override).not.toBeNull();
        act(() => {
            void override!.open({ war: mock.war }, { panelId: "BwBoardTransformPanel", layer: 0, notifyClosed: vi.fn() });
        });
        expect(document.querySelector("[data-panel-id='BwBoardTransformPanel']")).not.toBeNull();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);

        // Hot rollback closes open modals, releases blockers, and removes overrides.
        act(() => {
            UiBridges_PanelOverrideRegistry.setDisabledSlices([WAR_DIALOGS_SLICE_ID]);
        });
        expect(document.querySelector("[data-panel-id='BwBoardTransformPanel']")).toBeNull();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        for (const panelId of WAR_DIALOGS_OVERRIDE_PANEL_IDS) {
            expect(UiBridges_PanelOverrideRegistry.getOverride(panelId)).toBeNull();
        }

        uninstall();
    });

    it("renders multi-mode WarMenuModal and WarAdvancedMenuModal differences", async () => {
        const controller = createWarDialogsController();
        const uninstall = installWarDialogsSlice(controller);
        const mpwMock = createBaseMockWar({ warType: WarTypes_Constants.WarTypeId.McwStd });
        Object.setPrototypeOf(mpwMock.war, MultiPlayerWar_Model_MpwWar.MpwWar.prototype);

        vi.spyOn(WatchWar_Model_WwModel, "getWatchIncomingInfo").mockResolvedValue({
            getRequestSrcUserIdArray: () => [99],
        } as never);
        vi.spyOn(MultiPlayerWar_Model_MpwModel, "checkIsRedForAllMyWars").mockResolvedValue(true);
        const syncSpy = vi.spyOn(MultiPlayerWar_Model_MpwProxy, "reqMpwCommonSyncWar").mockImplementation(() => undefined);

        render(<WarDialogsOverlayHost controller={controller} />);

        act(() => {
            controller.openMpwWarMenu(mpwMock.war as unknown as MultiPlayerWar_Model_MpwWar.MpwWar);
        });
        await waitFor(() => {
            expect(document.querySelector("[data-war-menu-red-dot='spectate']")).not.toBeNull();
            expect(document.querySelector("[data-war-menu-red-dot='warList']")).not.toBeNull();
        });
        fireEvent.click(document.querySelector("[data-war-menu-action='sync']")!);
        expect(syncSpy).toHaveBeenCalledTimes(1);

        // Re-open MPW menu (sync closes the menu) and enter advanced menu
        act(() => {
            controller.openMpwWarMenu(mpwMock.war as unknown as MultiPlayerWar_Model_MpwWar.MpwWar);
        });
        fireEvent.click(document.querySelector("[data-war-menu-action='advanced']")!);
        await waitFor(() => {
            expect(document.querySelector("[data-panel-id='MpwWarAdvancedMenuPanel']")).not.toBeNull();
        });
        expect(document.querySelector("[data-war-adv-action='draw']")).not.toBeNull();
        expect(document.querySelector("[data-war-adv-action='surrender']")).not.toBeNull();
        expect(document.querySelector("[data-war-adv-action='deleteGame']")).toBeNull();

        // SPW RogueLike menu hides deleteGame and shows task objective when configured
        const rlMock = createBaseMockWar({ warType: WarTypes_Constants.WarTypeId.ScwStd, hasTaskObjectives: true });
        Object.setPrototypeOf(rlMock.war, RogueLike_War.War.prototype);
        act(() => {
            controller.openSpwWarMenu(rlMock.war as unknown as SinglePlayerWars_War.War);
        });
        expect(document.querySelector("[data-war-menu-action='save']")).not.toBeNull();
        expect(document.querySelector("[data-war-menu-action='load']")).not.toBeNull();
        expect(document.querySelector("[data-war-menu-action='objective']")).not.toBeNull();
        act(() => {
            controller.openSpwWarAdvancedMenu(rlMock.war as unknown as SinglePlayerWars_War.War);
        });
        expect(document.querySelector("[data-war-adv-action='deleteGame']")).toBeNull();

        // Standard SPW shows deleteGame and triggers confirm
        const spwMock = createBaseMockWar({ warType: WarTypes_Constants.WarTypeId.ScwStd });
        Object.setPrototypeOf(spwMock.war, SingleCustomWars_War.War.prototype);
        const deleteSaveSpy = vi.spyOn(SinglePlayerMode_Model_SpmProxy, "reqSpmDeleteWarSaveSlot").mockImplementation(() => undefined);
        vi.spyOn(UiBridges_AppUiBridge, "showConfirm").mockImplementation(opts => {
            void opts.callback();
        });
        act(() => {
            controller.openSpwWarAdvancedMenu(spwMock.war as unknown as SinglePlayerWars_War.War);
        });
        fireEvent.click(document.querySelector("[data-war-adv-action='deleteGame']")!);
        expect(deleteSaveSpy).toHaveBeenCalledWith(0);

        // RW menu shows favorite / rate / rotation
        const rwMock = createBaseMockWar({ warType: WarTypes_Constants.WarTypeId.Replay });
        Object.setPrototypeOf(rwMock.war, ReplayWar_Model_RwWar.RwWar.prototype);
        vi.spyOn(ReplayWar_Model_RwModel, "getReplaySelfRating").mockResolvedValue(8);
        vi.spyOn(Users_Model, "getSelfInfo").mockReturnValue(null);
        act(() => {
            controller.openRwWarMenu(rwMock.war as unknown as ReplayWar_Model_RwWar.RwWar);
        });
        expect(document.querySelector("[data-war-menu-action='favorite']")).not.toBeNull();
        expect(document.querySelector("[data-war-menu-action='rate']")).not.toBeNull();
        expect(document.querySelector("[data-war-menu-action='rotation']")).not.toBeNull();

        // HRW menu shows ongoing war + rotation
        const hrwMock = createBaseMockWar({ warType: WarTypes_Constants.WarTypeId.Replay });
        act(() => {
            controller.openHrwWarMenu(hrwMock.war as unknown as HalfwayReplayWar_Model_HrwWar.HrwWar);
        });
        expect(document.querySelector("[data-war-menu-goto-ongoing-war='true']")).not.toBeNull();
        expect(document.querySelector("[data-war-menu-action='rotation']")).not.toBeNull();

        uninstall();
    });

    it("handles ReplayProgressModal checkpoint selection and ReplayPauseTimeModal persistence", async () => {
        const controller = createWarDialogsController();
        const uninstall = installWarDialogsSlice(controller);
        const mock = createBaseMockWar();
        vi.spyOn(UiBridges_AppUiBridge, "withBlock").mockImplementation(async (_opts, fn) => fn());
        const setPauseSpy = vi.spyOn(AppSessions_LocalSettingsController, "setReplayPauseTime");
        const setPopupSpy = vi.spyOn(AppSessions_LocalSettingsController, "setIsShowReplayTurnStartPopup");
        vi.spyOn(LocalData_Storage, "getReplayPauseTime").mockReturnValue(500);
        vi.spyOn(LocalData_Storage, "getIsShowReplayTurnStartPopup").mockReturnValue(false);

        render(<WarDialogsOverlayHost controller={controller} />);

        act(() => {
            controller.openReplayProgress({ war: mock.war as never });
        });
        fireEvent.click(document.querySelector("[data-replay-progress-last='true']")!);
        fireEvent.click(document.querySelector("[data-replay-progress-confirm='true']")!);
        await waitFor(() => {
            expect(mock.loadCheckpoint).toHaveBeenCalledWith(2);
        });

        act(() => {
            controller.openPauseTime({ war: mock.war as never });
        });
        fireEvent.click(document.querySelector("[data-pause-preset='1000']")!);
        expect(setPauseSpy).toHaveBeenCalledWith(1000);
        fireEvent.click(screen.getByRole("switch"));
        expect(setPopupSpy).toHaveBeenCalledWith(true);

        uninstall();
    });

    it("verifies WarInfoModal lifecycle, fog masking, WarExtraInfoModal, and UnitListModal interactions", async () => {
        const controller = createWarDialogsController();
        const uninstall = installWarDialogsSlice(controller);
        const fogMock = createBaseMockWar({ isFog: true });
        Object.setPrototypeOf(fogMock.war, SinglePlayerWars_War.War.prototype);
        const autoOpsSpy = vi.spyOn(WarOperations_AutoWarOpManager, "generateAndRunAutoOps").mockResolvedValue(undefined);
        vi.spyOn(NormalMap_Model_NormalMapModel, "getBriefData").mockResolvedValue({
            getMapNameArray: () => [{ languageType: Lang_Constants.LanguageType.English, text: "Test Bay" }],
            getDesignerName: () => "Tester",
        } as never);

        render(<WarDialogsOverlayHost controller={controller} />);

        act(() => {
            controller.openWarInfo({ war: fogMock.war });
        });
        expect(fogMock.setIsViewingWarInfo).toHaveBeenCalledWith(true);
        expect(document.querySelector("[data-panel-id='BwWarInfoPanel']")?.textContent).toContain("????");

        fireEvent.click(document.querySelector("[data-war-info-units='true']")!);
        await waitFor(() => {
            expect(document.querySelector("[data-panel-id='BwUnitListPanel']")).not.toBeNull();
        });

        // Re-open WarInfoModal (Units button closes it) to open WarExtraInfoModal
        act(() => {
            controller.openWarInfo({ war: fogMock.war });
        });
        fireEvent.click(document.querySelector("[data-war-info-extra='true']")!);
        await waitFor(() => {
            expect(document.querySelector("[data-panel-id='BwWarExtraInfoPanel']")).not.toBeNull();
        });
        expect(document.querySelector("[data-war-extra-value='turns']")?.textContent).toBe("3 / 50");

        // Closing WarInfoModal calls setIsViewingWarInfo(false) + generateAndRunAutoOps
        act(() => {
            controller.closeWarInfo(false);
        });
        expect(fogMock.setIsViewingWarInfo).toHaveBeenCalledWith(false);
        expect(autoOpsSpy).toHaveBeenCalledWith(fogMock.war);

        // UnitListModal first click moves cursor, second click selects unit
        const moveCursor = vi.fn();
        const selectUnit = vi.fn();
        act(() => {
            controller.openUnitList({
                war: fogMock.war,
                callbackForMoveCursor: moveCursor,
                callbackForSelectUnit: selectUnit,
            });
        });
        const firstUnitBtn = document.querySelector("[data-unit-list-item='11']")!;
        fireEvent.click(firstUnitBtn);
        expect(moveCursor).toHaveBeenCalledTimes(1);
        expect(selectUnit).not.toHaveBeenCalled();
        fireEvent.click(document.querySelector("[data-unit-list-select-btn='11']")!);
        expect(selectUnit).toHaveBeenCalledTimes(1);

        uninstall();
    });

    it("renders all 8 players simultaneously in WarInfoModal without P1-P4/P5-P8 pagination", async () => {
        const controller = createWarDialogsController();
        const uninstall = installWarDialogsSlice(controller);
        const mock8 = createBaseMockWar({ playersCount: 8 });
        vi.spyOn(Users_Model, "getUserNickname").mockImplementation(async uid => `User${uid}`);

        render(<WarDialogsOverlayHost controller={controller} />);

        act(() => {
            controller.openWarInfo({ war: mock8.war });
        });

        const dialog = document.querySelector("[data-panel-id='BwWarInfoPanel']");
        expect(dialog).not.toBeNull();
        for (let idx = 1; idx <= 8; ++idx) {
            const headerBtn = dialog!.querySelector(`[data-war-info-player='${idx}']`);
            expect(headerBtn).not.toBeNull();
            expect(headerBtn!.textContent).toContain(`P${idx}`);
        }
        const rows = dialog!.querySelectorAll("tbody tr");
        expect(rows.length).toBeGreaterThan(0);
        for (const row of Array.from(rows)) {
            expect(row.querySelectorAll("td")).toHaveLength(9);
        }
        expect(dialog!.textContent).toContain("8000");
        expect(dialog!.querySelector("[data-war-info-prev-page]")).toBeNull();
        expect(dialog!.querySelector("[data-war-info-next-page]")).toBeNull();
        expect(dialog!.textContent).not.toContain("P1–P4");
        expect(dialog!.textContent).not.toContain("P5–P8");

        const footerCloseBtn = dialog!.querySelector("[data-tw-overlay-footer='true'] button");
        expect(footerCloseBtn).not.toBeNull();
        fireEvent.click(footerCloseBtn!);
        await waitFor(() => {
            expect(document.querySelector("[data-panel-id='BwWarInfoPanel']")).toBeNull();
        });

        uninstall();
    });

    it("renders editable property tips in WarInfoModal footer instead of header for custom and free single-player wars", async () => {
        const controller = createWarDialogsController();
        const uninstall = installWarDialogsSlice(controller);
        const tipsText = "You can modify the property values by clicking on them.";
        vi.spyOn(WarOperations_AutoWarOpManager, "generateAndRunAutoOps").mockResolvedValue(undefined);

        render(<WarDialogsOverlayHost controller={controller} />);

        for (const warProto of [SingleCustomWars_War.War.prototype, SingleFreeWars_War.War.prototype]) {
            const editableMock = createBaseMockWar();
            Object.setPrototypeOf(editableMock.war, warProto);

            act(() => {
                controller.openWarInfo({ war: editableMock.war });
            });

            const dialog = document.querySelector("[data-panel-id='BwWarInfoPanel']");
            expect(dialog).not.toBeNull();
            const header = dialog!.querySelector("[data-tw-overlay-header='true']");
            const footer = dialog!.querySelector("[data-tw-overlay-footer='true']");
            expect(header).not.toBeNull();
            expect(footer).not.toBeNull();
            expect(header!.textContent).not.toContain(tipsText);
            expect(header!.querySelector("p")).toBeNull();
            const tipsEl = footer!.querySelector("[data-war-info-tips='true']");
            expect(tipsEl).not.toBeNull();
            expect(tipsEl!.textContent).toContain(tipsText);
            expect(footer!.querySelectorAll("button")).toHaveLength(1);
            expect(footer!.querySelector("button")?.textContent).toBe("Close");

            act(() => {
                controller.closeWarInfo(false);
            });
            await waitFor(() => {
                expect(document.querySelector("[data-panel-id='BwWarInfoPanel']")).toBeNull();
            });
        }

        const nonEditableMock = createBaseMockWar({ warType: WarTypes_Constants.WarTypeId.McwStd });
        act(() => {
            controller.openWarInfo({ war: nonEditableMock.war });
        });

        const dialog = document.querySelector("[data-panel-id='BwWarInfoPanel']");
        expect(dialog).not.toBeNull();
        expect(dialog!.querySelector("[data-war-info-tips='true']")).toBeNull();
        expect(dialog!.querySelector("[data-tw-overlay-header='true']")?.textContent).not.toContain(tipsText);
        const footer = dialog!.querySelector("[data-tw-overlay-footer='true']");
        expect(footer?.textContent).not.toContain(tipsText);
        expect(footer?.querySelectorAll("button")).toHaveLength(1);
        expect(footer?.querySelector("button")?.textContent).toBe("Close");

        act(() => {
            controller.closeWarInfo(false);
        });
        uninstall();
    });

    it("renders TileDetailModal (info rows, inline mark, buff list) and routes MapSimpleDialogueList directly to Slice 2B React panel", async () => {
        const controller = createWarDialogsController();
        const warUiController = createReactWarUiBridgeController();
        const uninstallDialogs = installWarDialogsSlice(controller);
        const uninstallHud = installWarHudSlice(warUiController);
        const uninstallWarUi = installReactWarUiBridge(warUiController);
        const mock = createBaseMockWar({ hasDialogues: true });
        Object.setPrototypeOf(mock.war, SinglePlayerWars_War.War.prototype);

        render(
            <>
                <WarDialogsOverlayHost controller={controller} />
                <WarPresentationOverlayHost controller={warUiController} />
            </>,
        );

        act(() => {
            controller.openTileDetail({ tile: mock.tile1 });
        });
        const tileDialog = document.querySelector("[data-panel-id='BwTileDetailPanel']");
        expect(tileDialog).not.toBeNull();
        // Inline mark toggle mutates SinglePlayerWar grid mark list
        fireEvent.click(document.querySelector("[data-tile-detail-mark-btn='true']")!);
        expect(mock.war.getGridMarkData().getGridIdAndMarkTypeIdList().length).toBeGreaterThan(0);

        // Buff list button opens React BuffListModal (BwTileBuffListPanel)
        fireEvent.click(document.querySelector("[data-tile-detail-buffs-btn='true']")!);
        await waitFor(() => {
            expect(document.querySelector("[data-panel-id='BwTileBuffListPanel']")).not.toBeNull();
        });
        expect(UiBridges_LegacyRuntime.openLegacyPanel).not.toHaveBeenCalled();

        // MapSimpleDialogueListModal opens Slice 2B React BwMapSimpleDialoguePanel with 0 legacy calls
        act(() => {
            controller.openMapSimpleDialogueList({ war: mock.war });
        });
        fireEvent.click(document.querySelector("[data-dialogue-repeatable-id='7']")!);
        await waitFor(() => {
            expect(document.querySelector("[data-panel-id='BwMapSimpleDialoguePanel']")).not.toBeNull();
        });
        expect(document.querySelector("[data-dialogue-content-bottom='true']")).toHaveTextContent("Hello commander");
        expect(UiBridges_LegacyRuntime.openLegacyPanel).not.toHaveBeenCalled();

        uninstallWarUi();
        uninstallHud();
        uninstallDialogs();
    });

    it("renders TileStatistics, UnitStatistics, TaskObjective, and CustomCounters", () => {
        const controller = createWarDialogsController();
        const uninstall = installWarDialogsSlice(controller);
        const mock = createBaseMockWar({ hasTaskObjectives: true, hasDialogues: true });
        const statsInfo = UnitStatisticsInfo.fromJson({
            turnIndex: 1,
            playerIndex: 1,
            producedCountArray: [{ key: 1, value: 2 }],
        });

        render(<WarDialogsOverlayHost controller={controller} />);

        act(() => {
            controller.openTileStatistics({ war: mock.war });
            controller.openUnitStatistics({ war: mock.war, infoArray: [statsInfo] });
            controller.openTaskObjective({ war: mock.war });
            controller.openCustomCounterList({ war: mock.war });
        });

        expect(document.querySelector("[data-panel-id='BwTileStatisticsPanel']")).not.toBeNull();
        expect(document.querySelector("[data-panel-id='BwUnitStatisticsPanel']")).not.toBeNull();
        expect(document.querySelector("[data-objective-id='1']")).toHaveAttribute("data-completed", "false");
        expect(document.querySelector(`[data-custom-counter-id='${CustomCounters_Constants.Constants.MinId}']`)).not.toBeNull();

        fireEvent.click(document.querySelector("[data-unit-stat-mode-switch='true']")!);

        uninstall();
    });

    it("computes damage calculator results, swaps sides, saves/loads state, and opens both with/without data", () => {
        const gcData = createFakeGameConfig();
        const data = createDefaultCalculatorData(gcData, 1);
        data.attackerData = new AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData({
            ...data.attackerData,
            unitType: 2,
            unitWeaponType: Units_Constants.WeaponTypeId.Primary,
            hasPrimaryAmmo: true,
        });
        data.defenderData = new AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData({
            ...data.defenderData,
            unitType: 1,
            unitWeaponType: Units_Constants.WeaponTypeId.Secondary,
            hasPrimaryAmmo: false,
        });

        const revised = reviseWeaponType(cloneCalculatorData(data));
        expect(revised.attackerData.unitWeaponType).toBe(Units_Constants.WeaponTypeId.Primary);

        const result = computeDamageCalculatorResult(data);
        expect(result.attackMin).not.toBeNull();
        expect(result.attackMax).not.toBeNull();
        expect(result.attackInfoArray.length).toBeGreaterThan(0);
        expect(result.counterSummaries.length).toBeGreaterThan(0);

        saveCalculatorState(data);
        expect(loadSavedCalculatorState()?.attackerData.unitType).toBe(2);

        const controller = createWarDialogsController();
        const uninstall = installWarDialogsSlice(controller);
        const mock = createBaseMockWar({ gcData });
        render(<WarDialogsOverlayHost controller={controller} />);

        // Entry with data: null (from WarMenu)
        act(() => {
            controller.openDamageCalculator({ war: mock.war, data: null, needReviseWeaponType: true });
        });
        expect(document.querySelector("[data-calc-attack-result='true']")).not.toBeNull();

        // Entry with explicit data (from BwDamagePreviewPanel)
        act(() => {
            controller.openDamageCalculator({ war: mock.war, data, needReviseWeaponType: false });
        });
        fireEvent.click(document.querySelector("[data-calc-swap-btn='true']")!);
        fireEvent.click(document.querySelector("[data-calc-save-btn='true']")!);
        expect(loadSavedCalculatorState()?.defenderData.unitType).toBe(2);

        uninstall();
    });

    it("controls BoardTransformModal with accurate BoardViewTransformId labels, MarkGridModal, and TalentDrawModal", async () => {
        const controller = createWarDialogsController();
        const uninstall = installWarDialogsSlice(controller);
        const mock = createBaseMockWar({ hasActiveTalentDraw: true });
        Object.setPrototypeOf(mock.war, SinglePlayerWars_War.War.prototype);

        let currentTransformId: number = Geometries_Constants.BoardViewTransformId.Identity;
        vi.spyOn(UiBridges_BoardCameraBridge, "getCameraSnapshot").mockImplementation(() => ({
            transformId: currentTransformId,
        } as never));
        vi.spyOn(UiBridges_BoardCameraBridge, "subscribeCameraChanged").mockReturnValue(() => undefined);
        const cwSpy = vi.spyOn(UiBridges_BoardCameraBridge, "rotateClockwise90").mockImplementation(() => {
            currentTransformId = Geometries_Constants.BoardViewTransformId.Rotate90;
        });
        const ccwSpy = vi.spyOn(UiBridges_BoardCameraBridge, "rotateCounterClockwise90").mockImplementation(() => {
            currentTransformId = Geometries_Constants.BoardViewTransformId.Transpose;
        });
        const flipHSpy = vi.spyOn(UiBridges_BoardCameraBridge, "flipHorizontal").mockImplementation(() => {
            currentTransformId = Geometries_Constants.BoardViewTransformId.FlipH;
        });
        const flipVSpy = vi.spyOn(UiBridges_BoardCameraBridge, "flipVertical").mockImplementation(() => {
            currentTransformId = Geometries_Constants.BoardViewTransformId.FlipV;
        });
        const resetSpy = vi.spyOn(UiBridges_BoardCameraBridge, "resetBoardViewTransform").mockImplementation(() => {
            currentTransformId = Geometries_Constants.BoardViewTransformId.Identity;
        });

        render(<WarDialogsOverlayHost controller={controller} />);

        act(() => {
            controller.openBoardTransform({ war: mock.war });
        });
        fireEvent.click(document.querySelector("[data-transform-cw='true']")!);
        expect(cwSpy).toHaveBeenCalledTimes(1);
        expect(document.querySelector("[data-transform-state='1']")?.textContent).toContain("90°");

        fireEvent.click(document.querySelector("[data-transform-ccw='true']")!);
        expect(ccwSpy).toHaveBeenCalledTimes(1);
        expect(document.querySelector("[data-transform-state='6']")?.textContent).toContain("90° · FLIP H");

        fireEvent.click(document.querySelector("[data-transform-flip-h='true']")!);
        expect(flipHSpy).toHaveBeenCalledTimes(1);
        expect(document.querySelector("[data-transform-state='4']")?.textContent).toContain("FLIP H");

        fireEvent.click(document.querySelector("[data-transform-flip-v='true']")!);
        expect(flipVSpy).toHaveBeenCalledTimes(1);
        expect(document.querySelector("[data-transform-state='5']")?.textContent).toContain("FLIP V");

        fireEvent.click(document.querySelector("[data-transform-reset='true']")!);
        expect(resetSpy).toHaveBeenCalledTimes(1);
        expect(document.querySelector("[data-transform-state='0']")?.textContent).toContain("0°");

        // MarkGridModal toggle visibility + batch mark confirm
        const showConfirmSpy = vi.spyOn(UiBridges_AppUiBridge, "showConfirm").mockImplementation(opts => {
            void opts.callback();
        });
        act(() => {
            controller.openMarkGrid({ war: mock.war });
        });
        fireEvent.click(document.querySelector(`[data-mark-grid-visible-type='${GridMarks_Constants.TypeId.MinMarkTypeId}']`)!);
        fireEvent.click(document.querySelector("[data-mark-grid-apply-show='true']")!);
        expect(mock.war.getGridMarkData().getHiddenMarkTypeIdList()).toContain(GridMarks_Constants.TypeId.MinMarkTypeId);
        fireEvent.click(document.querySelector("[data-mark-grid-batch-mark='true']")!);
        expect(showConfirmSpy).toHaveBeenCalled();

        // TalentDrawModal displays offers, claims talent, and auto-closes on BwPlayerTalentDrawChanged
        const claimSpy = vi.spyOn(SinglePlayerWars_LocalGateway, "reqPlayerClaimTalentDraw").mockResolvedValue(undefined);
        act(() => {
            controller.openTalentDraw({ war: mock.war });
        });
        expect(document.querySelector("[data-talent-offer-id='101']")).not.toBeNull();
        expect(document.querySelector("[data-talent-offer-id='102']")).not.toBeNull();
        fireEvent.click(document.querySelector("[data-talent-select-btn='101']")!);
        await waitFor(() => {
            expect(claimSpy).toHaveBeenCalledWith(mock.war, 101);
        });

        act(() => {
            controller.openTalentDraw({ war: mock.war });
        });
        mock.war.getPlayerInTurn = () => ({ ...mock.war.getPlayer(1), getActiveTalentDraw: () => null }) as never;
        act(() => {
            Notifications_Dispatcher.dispatch("BwPlayerTalentDrawChanged", { war: mock.war });
        });
        await waitFor(() => {
            expect(document.querySelector("[data-panel-id='BwTalentDrawPanel']")).toBeNull();
        });

        uninstall();
    });

    it("enforces D2.5 compact OverlayChrome at 844x390 and yields to active legacy modals", () => {
        setViewport(844, 390);
        const controller = createWarDialogsController();
        const uninstall = installWarDialogsSlice(controller);
        const mock = createBaseMockWar();
        Object.setPrototypeOf(mock.war, SinglePlayerWars_War.War.prototype);
        vi.spyOn(Users_Model, "getSelfUserId").mockReturnValue(1001);
        render(<WarDialogsOverlayHost controller={controller} />);

        act(() => {
            controller.openUnitDetail({
                war: mock.war,
                unit: mock.unit1,
                canDelete: true,
            });
        });

        const dialog = document.querySelector("[data-panel-id='BwUnitDetailPanel']");
        expect(dialog).not.toBeNull();
        expect(dialog?.querySelector("[data-tw-overlay-header='true']")).not.toBeNull();
        expect(dialog?.querySelector("[data-tw-overlay-footer='true']")).not.toBeNull();
        expect(dialog?.closest("[data-tw-modal-compact='true']") ?? dialog?.querySelector("[data-tw-modal-compact='true']")).not.toBeNull();
        expect(screen.getAllByRole("button", { name: "Close" }).length).toBeGreaterThan(0);

        // Coexistence yield when a legacy modal (e.g. MpwSpectatePanel) opens
        act(() => {
            UiBridges_CanvasSurfaceBridge.setActiveLegacyModalPanelIds(["MpwSpectatePanel"]);
        });
        expect(dialog?.closest(".invisible")).not.toBeNull();

        act(() => {
            UiBridges_CanvasSurfaceBridge.setActiveLegacyModalPanelIds([]);
        });
        expect(dialog?.closest(".invisible")).toBeNull();

        // Trigger unit delete button
        const confirmSpy = vi.spyOn(UiBridges_AppUiBridge, "showConfirm");
        fireEvent.click(document.querySelector("[data-unit-detail-delete-btn='true']")!);
        expect(confirmSpy).toHaveBeenCalledTimes(1);

        uninstall();
    });

    it("matches DamageChartModal styling in UnitDetailModal across desktop, portrait, and short landscape", async () => {
        const controller = createWarDialogsController();
        const uninstall = installWarDialogsSlice(controller);
        const mock = createBaseMockWar();
        const origGetTileTemplateCfg = mock.gcData.getTileTemplateCfg;
        const origGetCoBasicCfg = mock.gcData.getCoBasicCfg;
        const origGetCommonSettingManager = mock.war.getCommonSettingManager;
        const origGetPlayer = mock.unit1.getPlayer;
        mock.gcData.getTileTypeArrayForDamageChart = () => [1];
        mock.gcData.getTileTemplateCfg = (tileType: number) => ({
            ...origGetTileTemplateCfg(tileType)!,
            getArmorTypeId: () => 1,
        }) as ReturnType<typeof origGetTileTemplateCfg>;
        mock.gcData.getCoBasicCfg = (coId: number) => ({
            ...origGetCoBasicCfg(coId)!,
            getMaxBoardCount: () => 0,
        }) as ReturnType<typeof origGetCoBasicCfg>;
        mock.gcData.getDamageChartCfgs = (unitType: number) => ({
            1: {
                [Units_Constants.WeaponTypeId.Primary]: { getDamage: () => (unitType === 2 ? 55 : null) },
                [Units_Constants.WeaponTypeId.Secondary]: { getDamage: () => (unitType === 1 ? 55 : 15) },
            },
        });
        mock.war.getCommonSettingManager = () => {
            const mgr = origGetCommonSettingManager();
            const origWarRule = mgr.getInstanceWarRule();
            return {
                ...mgr,
                getPlayerRule: (idx: number) => origWarRule.getWarRuleCommonData().getPlayerRule(idx),
            } as ReturnType<typeof origGetCommonSettingManager>;
        };
        mock.unit1.getPlayer = () => ({
            ...origGetPlayer(),
            checkCoIsUsingActiveSkill: () => false,
            getCoUsingSkillType: () => CoSkills_Constants.SkillTypeId.Passive,
            getCoGridIndexListOnMap: () => [],
            getCoZoneRadius: () => 0,
        }) as ReturnType<typeof origGetPlayer>;
        mock.unit1.getGridX = () => 1;
        mock.unit1.getGridY = () => 1;
        Object.setPrototypeOf(mock.war, SinglePlayerWars_War.War.prototype);
        vi.spyOn(Users_Model, "getSelfUserId").mockReturnValue(1001);

        try {
            // Desktop (1440x900)
            setViewport(1440, 900);
            const { unmount: unmountDesktop } = render(<WarDialogsOverlayHost controller={controller} />);
            act(() => {
                controller.openUnitDetail({
                    war: mock.war,
                    unit: mock.unit1,
                    canDelete: true,
                });
            });

            const dialog = document.querySelector("[data-panel-id='BwUnitDetailPanel']") as HTMLElement;
            expect(dialog).not.toBeNull();
            expect(dialog).toHaveClass("max-w-2xl", "h-[min(44rem,86dvh)]");

            const headerCard = dialog.querySelector("[data-unit-detail-header='true']") as HTMLElement;
            expect(headerCard).not.toBeNull();
            expect(headerCard).toHaveClass("shrink-0");
            const headerSprite = headerCard.querySelector("[data-live-unit-sprite]") as HTMLElement;
            expect(headerSprite).not.toBeNull();
            expect(headerSprite.style.width).toBe("32px");
            expect(headerSprite.parentElement).toHaveClass("size-12", "bg-surface-0");
            expect(headerCard.querySelector("[data-unit-detail-meta='true']")).toHaveTextContent("P1 · x1 y1");

            const headerBar = dialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            expect(headerBar.querySelector("[data-unit-detail-chart-btn='true']")).toHaveTextContent("Base Damage Chart");
            expect(headerBar.querySelector("[data-unit-detail-calculator-btn='true']")).toHaveTextContent("Damage Calculator");

            const statsGrid = dialog.querySelector("[data-unit-detail-stats='true']") as HTMLElement;
            expect(statsGrid).toHaveClass("shrink-0", "grid-cols-2", "sm:grid-cols-3", "lg:grid-cols-4");
            const cards = Array.from(statsGrid.querySelectorAll("[data-unit-stat]"));
            expect(cards.length).toBeGreaterThan(0);
            for (const card of cards) {
                expect(card.children).toHaveLength(2);
                expect(card.children[0]).toHaveAttribute("data-stat-card-row", "label");
                expect(card.children[1]).toHaveAttribute("data-stat-card-row", "value");
            }
            expect(statsGrid.querySelector("[data-unit-stat='hp'] [data-stat-card-value='true']")).toHaveClass("font-mono");
            expect(statsGrid.querySelector("[data-unit-stat='actionState'] [data-stat-card-value='true']")).not.toHaveClass("font-mono");
            expect(statsGrid.querySelector("[data-unit-stat='isCoOnboard'] [data-stat-card-value='true']")).not.toHaveClass("font-mono");

            const tablist = dialog.querySelector("[role='tablist']") as HTMLElement;
            const tabs = Array.from(tablist.querySelectorAll("[role='tab']"));
            expect(tabs).toHaveLength(2);
            const damageTab = dialog.querySelector("[data-damage-chart-tab='damage']") as HTMLElement;
            const moveCostTab = dialog.querySelector("[data-damage-chart-tab='moveCost']") as HTMLElement;
            expect(damageTab).toHaveAttribute("aria-selected", "true");
            expect(moveCostTab).toHaveAttribute("aria-selected", "false");

            const damageTableWrap = dialog.querySelector("[data-damage-table='true']") as HTMLElement;
            expect(damageTableWrap).toHaveClass("shrink-0", "overflow-x-auto");
            const damageTable = damageTableWrap.querySelector("table") as HTMLTableElement;
            expect(damageTable).not.toBeNull();
            expect(damageTable.querySelectorAll("thead tr")).toHaveLength(2);
            expect(damageTable.querySelector("[data-unit-sprite-type]")).toHaveAttribute("data-unit-sprite-size", "20");
            expect(damageTable.querySelector("[data-tile-sprite-type]")).toHaveAttribute("data-tile-sprite-size", "20");

            fireEvent.click(moveCostTab);
            expect(damageTab).toHaveAttribute("aria-selected", "false");
            expect(moveCostTab).toHaveAttribute("aria-selected", "true");
            const moveCostGrid = dialog.querySelector("[data-move-cost-table='true']") as HTMLElement;
            expect(moveCostGrid).toHaveClass("shrink-0");
            expect(moveCostGrid.querySelector("[data-tile-sprite-type]")).toHaveAttribute("data-tile-sprite-size", "20");

            // Clicking buffs button opens BwUnitBuffListPanel
            fireEvent.click(dialog.querySelector("[data-unit-detail-buffs-btn='true']")!);
            await waitFor(() => {
                expect(document.querySelector("[data-panel-id='BwUnitBuffListPanel']")).not.toBeNull();
            });
            act(() => {
                controller.closeUnitBuffList(false);
            });

            // Clicking calculator button opens CommonDamageCalculatorPanel
            fireEvent.click(headerBar.querySelector("[data-unit-detail-calculator-btn='true']")!);
            await waitFor(() => {
                expect(document.querySelector("[data-panel-id='CommonDamageCalculatorPanel']")).not.toBeNull();
            });
            act(() => {
                controller.closeDamageCalculator(false);
            });
            unmountDesktop();

            // Mobile portrait (375x812): single-column flow without 3rd Info tab + icon-only header actions
            setViewport(375, 812);
            const { unmount: unmountPortrait } = render(<WarDialogsOverlayHost controller={controller} />);
            act(() => {
                controller.openUnitDetail({
                    war: mock.war,
                    unit: mock.unit1,
                    canDelete: true,
                });
            });
            const portraitDialog = document.querySelector("[data-panel-id='BwUnitDetailPanel']") as HTMLElement;
            expect(portraitDialog.querySelector("[data-unit-detail-stats='true']")).not.toBeNull();
            expect(portraitDialog.querySelector("[data-damage-table='true']")).not.toBeNull();
            expect(portraitDialog.querySelectorAll("[role='tablist'] [role='tab']")).toHaveLength(2);
            const portraitHeader = portraitDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const portraitChartBtn = portraitHeader.querySelector("[data-unit-detail-chart-btn='true']") as HTMLElement;
            const portraitCalcBtn = portraitHeader.querySelector("[data-unit-detail-calculator-btn='true']") as HTMLElement;
            expect(portraitChartBtn).toHaveAttribute("aria-label", "Base Damage Chart");
            expect(portraitChartBtn.textContent).toBe("");
            expect(portraitCalcBtn).toHaveAttribute("aria-label", "Damage Calculator");
            expect(portraitCalcBtn.textContent).toBe("");
            unmountPortrait();

            // Mobile landscape short (844x390): shrink-0 guards on header, stats, tabs, panel, and tables
            setViewport(844, 390);
            const { unmount: unmountLandscape } = render(<WarDialogsOverlayHost controller={controller} />);
            act(() => {
                controller.openUnitDetail({
                    war: mock.war,
                    unit: mock.unit1,
                    canDelete: false,
                });
            });
            const landscapeDialog = document.querySelector("[data-panel-id='BwUnitDetailPanel']") as HTMLElement;
            expect(landscapeDialog.querySelector("[data-unit-detail-header='true']")).toHaveClass("shrink-0");
            expect(landscapeDialog.querySelector("[data-unit-detail-stats='true']")).toHaveClass("shrink-0");
            const landscapeTablist = landscapeDialog.querySelector("[role='tablist']") as HTMLElement;
            expect(landscapeTablist).toHaveClass("shrink-0");
            const landscapeDamageTable = landscapeDialog.querySelector("[data-damage-table='true']") as HTMLElement;
            expect(landscapeDamageTable).toHaveClass("shrink-0");
            expect(landscapeDamageTable.parentElement).toHaveClass("shrink-0");
            expect(landscapeDamageTable.parentElement?.parentElement).toHaveClass("shrink-0");
            unmountLandscape();

            // Cheat mode: shows rename button + edit pencil button invoking inputInteger
            setViewport(1440, 900);
            const cheatMock = createBaseMockWar({ warType: WarTypes_Constants.WarTypeId.Me });
            cheatMock.war.getCanCheat = () => true;
            const inputIntSpy = vi.spyOn(UiBridges_AppUiBridge, "inputInteger").mockImplementation(() => undefined);
            render(<WarDialogsOverlayHost controller={controller} />);
            act(() => {
                controller.openUnitDetail({
                    war: cheatMock.war,
                    unit: cheatMock.unit1,
                    canDelete: true,
                });
            });
            const cheatDialog = document.querySelector("[data-panel-id='BwUnitDetailPanel']") as HTMLElement;
            expect(cheatDialog.querySelector("[data-unit-detail-rename-btn='true']")).not.toBeNull();
            const editHpBtn = cheatDialog.querySelector("[data-unit-detail-edit-btn='hp']") as HTMLElement;
            expect(editHpBtn).not.toBeNull();
            fireEvent.click(editHpBtn);
            expect(inputIntSpy).toHaveBeenCalledTimes(1);
        } finally {
            uninstall();
        }
    });
});
