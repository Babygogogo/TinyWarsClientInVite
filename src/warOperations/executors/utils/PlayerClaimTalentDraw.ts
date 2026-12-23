import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    RogueLike_Utils,
    SinglePlayerWars_War,
    UiBridges_AppUiBridge,
    Utils_ClientErrorCode,
    WarOperations_Executors_Types,
    WarOperations_Executors_Utils_Common,
    type BaseWar_Model_War,
} from "../../../internal.ts";
import { WoContainer } from "../../../proto/schema/CommonProto/WarOperation/WoContainer.ts";
import type { WoPlayerClaimTalentDraw } from "../../../proto/schema/CommonProto/WarOperation/WoPlayerClaimTalentDraw.ts";

function showClaimToast(war: BaseWar_Model_War.War, playerIndex: number, talentId: number): void {
    if (talentId > 0) {
        const gcData = war.getGcData();
        const cfg    = gcData.getRogueLikeTalentCfg(talentId);
        const name   = cfg ? RogueLike_Utils.getTalentName(gcData, cfg) : `#${talentId}`;
        UiBridges_AppUiBridge.showToast(Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatPlayerGainedTalent, playerIndex, name));
    } else {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatPlayerSkippedTalentDraw, playerIndex));
    }
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export async function executeAsOuterWar(war: BaseWar_Model_War.War, action: WoPlayerClaimTalentDraw, isFast: boolean): Promise<void> {
    const playerInTurn    = war.getPlayerInTurn();
    const actionExtraData = Helpers_Misc.getExisted(action.getExtraData(), Utils_ClientErrorCode.ClientErrorCode.WarOperationExecutor_PlayerClaimTalentDraw_00);
    const talentId        = actionExtraData.getTalentId();
    const commonExtraData = Helpers_Misc.getExisted(actionExtraData.getCommonExtraData(), Utils_ClientErrorCode.ClientErrorCode.WarOperationExecutor_PlayerClaimTalentDraw_01);

    WarOperations_Executors_Utils_Common.handleCommonExtraData({
        war             : war,
        commonExtraData : commonExtraData,
        isFastExecute   : isFast,
    });

    if (!isFast) {
        showClaimToast(war, playerInTurn.getPlayerIndex(), talentId);
        const playerIndexInTurn = playerInTurn.getPlayerIndex();
        for (const unit of war.getUnitMap().getAllUnitsOnMap()) {
            if (unit.getPlayerIndex() === playerIndexInTurn) {
                unit.flushDataToView();
            }
        }
    }

    war.updateTilesAndUnitsOnVisibilityChanged(isFast);
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export function executeAsInnerWar(war: SinglePlayerWars_War.War, operation: WoPlayerClaimTalentDraw): WarOperations_Executors_Types.ExecutionResultForInnerWarOperation {
    const allTileAppearanceInfosBeforeAction   = war.getTileMap().generateAllTileAppearanceInfos();
    const visibleThingsForEachTeamBeforeAction = war.getVisibleThingsForEachTeam();
    const playerInTurn                         = war.getPlayerInTurn();
    const talentId                             = operation.getTalentId();
    const changedThings                        = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();

    const activeUnusedScore                    = Math.max(0, playerInTurn.getActiveTalentDraw()?.getUnusedScore() ?? 0);
    playerInTurn.setActiveTalentDraw(null, false);
    if (talentId > 0) {
        playerInTurn.addOwnedTalentAndApplyBonus(talentId, war.getGcData(), false);
    } else if (activeUnusedScore > 0) {
        playerInTurn.addSkippedTalentDrawScore(activeUnusedScore, false);
    }
    changedThings.addPlayer(playerInTurn);

    return (extraChangedThings, operationId) => WarOperations_Executors_Utils_Common.postProcessInnerWarOperation({
        war                                  : war,
        allTileAppearanceInfosBeforeAction   : allTileAppearanceInfosBeforeAction,
        visibleThingsForEachTeamBeforeAction : visibleThingsForEachTeamBeforeAction,
        visibilityArrayFromPathsBeforeAction : undefined,
        changedThings                        : changedThings.mergeFrom(extraChangedThings),
        thingsForMovePath                    : undefined,
        createMessage                        : commonExtraData => {
            const woContainer = new WoContainer();
            woContainer.setOperationId(operationId);

            const warOp = woContainer.createIfNotExistsWoPlayerClaimTalentDraw();
            warOp.setTalentId(talentId);

            const extraData = warOp.createIfNotExistsExtraData();
            extraData.setCommonExtraData(commonExtraData);
            extraData.setTalentId(talentId);

            return woContainer;
        },
    });
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export async function executeAsUnifiedWar(war: BaseWar_Model_War.War, action: WoPlayerClaimTalentDraw, isFast: boolean): Promise<void> {
    const playerInTurn = war.getPlayerInTurn();
    const talentId     = action.getTalentId();

    const activeUnusedScore = Math.max(0, playerInTurn.getActiveTalentDraw()?.getUnusedScore() ?? 0);
    playerInTurn.setActiveTalentDraw(null, !isFast);
    if (talentId > 0) {
        playerInTurn.addOwnedTalentAndApplyBonus(talentId, war.getGcData(), !isFast);
    } else if (activeUnusedScore > 0) {
        playerInTurn.addSkippedTalentDrawScore(activeUnusedScore, !isFast);
    }

    if (!isFast) {
        showClaimToast(war, playerInTurn.getPlayerIndex(), talentId);
    }

    war.updateTilesAndUnitsOnVisibilityChanged(isFast);
}
