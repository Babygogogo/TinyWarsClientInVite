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
import type { WoPlayerOpenTalentDraw } from "../../../proto/schema/CommonProto/WarOperation/WoPlayerOpenTalentDraw.ts";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function revise(war: BaseWar_Model_War.War, _rawAction: WoPlayerOpenTalentDraw, requesterUserId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): WarOperations_Revisers_Result.Result {
    if (war.getTurnPhaseCode() !== Turns_Constants.PhaseCode.Main) {
        return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerOpenTalentDraw_00);
    }

    const playerInTurn = war.getPlayerInTurn();
    if ((playerInTurn == null) ||
        (playerInTurn.getPlayerIndex() === Players_Constants.PlayerIndex.Neutral) ||
        (playerInTurn.getAliveState() !== Players_Constants.AliveStateId.Alive) ||
        (playerInTurn.getUserId() != requesterUserId)
    ) {
        return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerOpenTalentDraw_01);
    }

    if (playerInTurn.getHasActiveTalentDrawOffer() || (playerInTurn.getActiveTalentDrawOfferArray().length > 0)) {
        return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerOpenTalentDraw_02);
    }

    const pendingTickets = playerInTurn.getPendingTalentDrawTicketArray();
    if (pendingTickets.length <= 0) {
        return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerOpenTalentDraw_03);
    }

    const headTicket = pendingTickets[0];
    if (!RogueLike_Utils.checkHasEligibleTalentForInBattleDraw(war.getGcData(), playerInTurn, headTicket.getRarityWeightMultipliers())) {
        return WarOperations_Revisers_Result.Result.create(Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerOpenTalentDraw_04);
    }

    return WarOperations_Revisers_Result.Result.create2(WoContainer.fromJson({
        WoPlayerOpenTalentDraw : { recordedOfferedTalentIdArray: [] },
    }));
}
