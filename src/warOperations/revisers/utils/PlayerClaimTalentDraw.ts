import {
    Players_Constants,
    RogueLike_Utils,
    Turns_Constants,
    Utils_ClientErrorCode,
    WarOperations_Revisers_Result,
    type AuxiliaryTypes_AuxiliaryTypes,
    type BaseWar_Model_War,
} from "../../../internal.ts";
import { WoContainer } from "../../../proto/schema/CommonProto/WarOperation/WoContainer.ts";
import type { WoPlayerClaimTalentDraw } from "../../../proto/schema/CommonProto/WarOperation/WoPlayerClaimTalentDraw.ts";

export function revise(war: BaseWar_Model_War.War, rawAction: WoPlayerClaimTalentDraw, requesterUserId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): WarOperations_Revisers_Result.Result {
    if (war.getTurnPhaseCode() !== Turns_Constants.PhaseCode.Main) {
        return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerClaimTalentDraw_00);
    }

    const playerInTurn = war.getPlayerInTurn();
    if ((playerInTurn == null) ||
        (playerInTurn.getPlayerIndex() === Players_Constants.PlayerIndex.Neutral) ||
        (playerInTurn.getAliveState() !== Players_Constants.AliveStateId.Alive) ||
        (playerInTurn.getUserId() != requesterUserId)
    ) {
        return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerClaimTalentDraw_01);
    }

    const activeOffers = playerInTurn.getActiveTalentDraw()?.getOfferArray() ?? [];
    if (activeOffers.length <= 0) {
        return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerClaimTalentDraw_02);
    }

    const talentId = rawAction.getTalentId();
    if (talentId !== 0) {
        if (!activeOffers.includes(talentId)) {
            return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerClaimTalentDraw_03);
        }

        const gcData    = war.getGcData();
        const targetCfg = gcData.getRogueLikeTalentCfg(talentId);
        if ((targetCfg == null) || (!targetCfg.getIsEnabled())) {
            return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerClaimTalentDraw_04);
        }

        const ownedTalentArray = playerInTurn.getOwnedTalentArray();
        if (RogueLike_Utils.hasTalentMutexConflict(gcData, ownedTalentArray, targetCfg)) {
            return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerClaimTalentDraw_05);
        }

        const ownedCount    = RogueLike_Utils.getOwnedTalentCount(ownedTalentArray, talentId);
        const maxStackCount = targetCfg.getMaxStackCount();
        if ((maxStackCount > 0) && (ownedCount >= maxStackCount)) {
            return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerClaimTalentDraw_06);
        }

        if (RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimitByCounts(
            playerInTurn.getAdditionalPassiveSkillIdList().length,
            playerInTurn.getAdditionalCopSkillIdList().length,
            playerInTurn.getAdditionalScopSkillIdList().length,
            targetCfg,
        )) {
            return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerClaimTalentDraw_07);
        }
    }

    return WarOperations_Revisers_Result.Result.create2(WoContainer.fromJson({
        WoPlayerClaimTalentDraw : {
            talentId,
        },
    }));
}
