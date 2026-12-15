import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    AuxiliaryTypes_GridIndex,
    Destructions_Utils,
    Helpers_Misc,
    Helpers_Team,
    Lang_TextType,
    Lang_Utils,
    MapEditor_Models_MeWar,
    MultiPlayerWar_Model_MpwWar,
    ReplayWar_Model_RwWarBase,
    SinglePlayerWars_War,
    TestWar_Model_TwWar,
    Units_Constants,
    Units_Unit,
    Units_Utils_Serialization,
    Visibilities_Utils,
    WarOperations_Executors_Types,
    WarOperations_Executors_Utils_Common,
    type BaseWar_Model_War,
} from "../../../internal.ts";
import { WoContainer } from "../../../proto/schema/CommonProto/WarOperation/WoContainer.ts";
import type { WoPlayerDeleteUnit } from "../../../proto/schema/CommonProto/WarOperation/WoPlayerDeleteUnit.ts";
import { WsUnitStatistics } from "../../../proto/schema/CommonProto/WarSerialization/WsUnitStatistics.ts";

////////////////////////////////////////////////////////////////////////////////////////////////////
export async function executeAsOuterWar(war: BaseWar_Model_War.War, action: WoPlayerDeleteUnit, isFast: boolean): Promise<void> {
    const actionExtraData = Helpers_Misc.getExisted(action.getExtraData());
    const commonExtraData = Helpers_Misc.getExisted(actionExtraData.getCommonExtraData());
    if (!isFast) {
        await war.showTempUnitMoveAnimation({
            movingUnitAndPath : commonExtraData.getMovingUnitAndPath(),
            aiming            : null,
            callback          : undefined,
        });
    }

    WarOperations_Executors_Utils_Common.handleCommonExtraData({
        war             : war,
        commonExtraData : commonExtraData,
        isFastExecute   : isFast,
    });

    war.updateTilesAndUnitsOnVisibilityChanged(isFast);
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export function executeAsInnerWar(war: SinglePlayerWars_War.War, operation: WoPlayerDeleteUnit): WarOperations_Executors_Types.ExecutionResultForInnerWarOperation {
    const gridIndex                             = Helpers_Misc.getExisted(AuxiliaryTypes_GridIndex.GridIndex.convertGridIndex(operation.getGridIndex()));
    const allTileAppearanceInfosBeforeAction    = war.getTileMap().generateAllTileAppearanceInfos();
    const visibleThingsForEachTeamBeforeAction  = war.getVisibleThingsForEachTeam();
    const visibilityArrayFromPathsBeforeAction  = war.getFogMap().getVisibilityArrayFromPaths(war.getPlayerIndexInTurn());
    const focusUnit                             = Helpers_Misc.getExisted(war.getUnitMap().getUnitOnMap(gridIndex));
    const changedThings                         = deleteUnitAndMaybeReborn({
        war                  : war,
        gridIndex            : gridIndex,
        focusUnit            : focusUnit,
        showExplosionEffect  : false,
        needUnitView         : false,
        needUpdatePlayerView : false,
    });
    return (extraChangedThings, operationId) => WarOperations_Executors_Utils_Common.postProcessInnerWarOperation({
        war                                  : war,
        allTileAppearanceInfosBeforeAction   : allTileAppearanceInfosBeforeAction,
        visibleThingsForEachTeamBeforeAction : visibleThingsForEachTeamBeforeAction,
        visibilityArrayFromPathsBeforeAction : visibilityArrayFromPathsBeforeAction,
        changedThings                        : changedThings.mergeFrom(extraChangedThings),
        thingsForMovePath                    : undefined,
        createMessage                        : commonExtraData => {
            const woContainer = new WoContainer();
            woContainer.setOperationId(operationId);
            woContainer.createIfNotExistsWoPlayerDeleteUnit().createIfNotExistsExtraData().setCommonExtraData(commonExtraData);

            return woContainer;
        },
    });
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export async function executeAsUnifiedWar(war: BaseWar_Model_War.War, action: WoPlayerDeleteUnit, isFast: boolean): Promise<void> {
    const gridIndex = Helpers_Misc.getExisted(AuxiliaryTypes_GridIndex.GridIndex.convertGridIndex(action.getGridIndex()));
    const focusUnit = war.getUnitMap().getUnitOnMap(gridIndex);
    if (focusUnit) {
        deleteUnitAndMaybeReborn({
            war                  : war,
            gridIndex            : gridIndex,
            focusUnit            : focusUnit,
            showExplosionEffect  : !isFast,
            needUnitView         : war.getView() != null,
            needUpdatePlayerView : !isFast,
        });
    }

    war.updateTilesAndUnitsOnVisibilityChanged(isFast);
}

////////////////////////////////////////////////////////////////////////////////////////////////////
function deleteUnitAndMaybeReborn({ war, gridIndex, focusUnit, showExplosionEffect, needUnitView, needUpdatePlayerView }: {
    war                  : BaseWar_Model_War.War;
    gridIndex            : AuxiliaryTypes_GridIndex.GridIndex;
    focusUnit            : Units_Unit.Unit;
    showExplosionEffect  : boolean;
    needUnitView         : boolean;
    needUpdatePlayerView : boolean;
}): AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation {
    if (war.getGcData().getSystemCfg().getIsPathVisionEnabled()) {
        war.getFogMap().updateMapFromPathsByUnitAndPath({
            unit           : focusUnit,
            unitVisionInfo : focusUnit.getVisionInfo(),
            path           : [gridIndex],
        });
    }

    const oldUnitTypeId     = focusUnit.getUnitTypeId();
    const rebornUnitTypeId  = focusUnit.getRebornUnitTypeIdWhenDeleted();
    const shouldReborn      = (rebornUnitTypeId != null) && (rebornUnitTypeId !== oldUnitTypeId);
    const oldCurrentHp      = focusUnit.getCurrentHp();
    const oldNormalizedHp   = focusUnit.getNormalizedCurrentHp();
    const oldPromotion      = focusUnit.getCurrentPromotion();
    const oldIsCoOnboard    = focusUnit.getIsCoOnboard();
    const oldProductionCost = focusUnit.getProductionCfgCost();
    const playerIndex       = focusUnit.getPlayerIndex();
    const player            = focusUnit.getPlayer();
    if ((shouldReborn) && (oldIsCoOnboard)) {
        focusUnit.setIsCoOnboard(false);
    }

    const changedThings = Destructions_Utils.destroyUnitOnMap(war, gridIndex, showExplosionEffect, (shouldReborn) && (oldIsCoOnboard) ? 1 : 0);
    if (shouldReborn) {
        const gcData             = war.getGcData();
        const unitMap            = war.getUnitMap();
        const newUnitTemplateCfg = Helpers_Misc.getExisted(gcData.getUnitTemplateCfg(rebornUnitTypeId));
        const newUnitId          = unitMap.getNextUnitId();
        const newUnitData        = Units_Utils_Serialization.create({
            unitType    : rebornUnitTypeId,
            unitId      : newUnitId,
            playerIndex : playerIndex,
            gridIndex   : gridIndex.toProto().toJson(),

            actionState  : Units_Constants.ActionStateId.Idle,
            currentHp    : Math.min(oldCurrentHp, newUnitTemplateCfg.getMaxHp()),
            aiMode       : 0,
            groupedTagId : 0,
            customNameId : null,

            currentPromotion     : oldPromotion,
            isDiving             : false,
            isCoOnboard          : oldIsCoOnboard,
            currentBuildMaterial : newUnitTemplateCfg.getMaxBuildMaterial() ?? 0,

            aiWeightedDestination           : null,
            forbiddenGroupedLocationIdArray : [],
            buffArray                       : [],

            primaryWeaponCurrentAmmo : newUnitTemplateCfg.getPrimaryWeaponMaxAmmo() ?? 0,
            flareCurrentAmmo         : newUnitTemplateCfg.getFlareMaxAmmo()         ?? 0,
            currentProduceMaterial   : newUnitTemplateCfg.getMaxProduceMaterial()   ?? 0,
            currentFuel              : newUnitTemplateCfg.getMaxFuel(),
            loaderUnitId             : null,
        });

        const rebornUnit = new Units_Unit.Unit(needUnitView);
        rebornUnit.init(newUnitData, gcData);
        rebornUnit.startRunning(war);
        unitMap.setNextUnitId(newUnitId + 1);
        unitMap.setUnitOnMap(rebornUnit);
        if (needUnitView) {
            rebornUnit.flushDataToView();
        }
        changedThings.addUnit(rebornUnit);

        const newProductionCost = newUnitTemplateCfg.getProductionCost();
        const fundOffset        = Math.floor(
            (oldProductionCost - newProductionCost) * oldNormalizedHp / Units_Constants.Hp.MaxNormalizedHp,
        );
        if (fundOffset !== 0) {
            player.addAndValidateFund(fundOffset, needUpdatePlayerView);
            changedThings.addPlayer(player);
        }

        const observerTeamIndexes = Visibilities_Utils.getObserverTeamIndexListForUnitOnMap({
            war       : war,
            gridIndex : gridIndex,
        });
        if (observerTeamIndexes != null) {
            war.getWarStatisticsManager().addUnitStatistics(WsUnitStatistics.fromJson({
                unitType                   : rebornUnitTypeId,
                dstPlayerIndex             : playerIndex,
                normalizedHpGain           : rebornUnit.getNormalizedCurrentHp(),
                normalizedHpLoss           : 0,
                unitGain                   : 1,
                unitLoss                   : 0,
                groupedObserverTeamIndexes : Helpers_Team.encodeTeamIndex(observerTeamIndexes),
            }));
        }
    }

    return changedThings;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function getDesc(war: BaseWar_Model_War.War, action: WoPlayerDeleteUnit): Promise<string | null> {
    if (war instanceof MapEditor_Models_MeWar.MeWar) {
        return null;
    } else if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
        return null;
    } else if (war instanceof ReplayWar_Model_RwWarBase.RwWarBase) {
        return `${Lang_Utils.getText(Lang_TextType.TextType.B0081)} ${war.getWarOperationDescSuffix()}`;
    } else if (war instanceof SinglePlayerWars_War.War) {
        return null;
    } else if (war instanceof TestWar_Model_TwWar.TwWar) {
        return null;
    } else {
        return null;
    }
}
