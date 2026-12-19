import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    ReplayWar_Model_RwWar,
    RogueLike_Utils,
    SinglePlayerWars_War,
    UiBridges_AppUiBridge,
    Utils_ClientErrorCode,
    WarOperations_Executors_Types,
    WarOperations_Executors_Utils_Common,
    type BaseWar_Model_War,
} from "../../../internal.ts";
import { WoContainer } from "../../../proto/schema/CommonProto/WarOperation/WoContainer.ts";
import type { WoPlayerOpenTalentDraw } from "../../../proto/schema/CommonProto/WarOperation/WoPlayerOpenTalentDraw.ts";
import { ActiveTalentDraw } from "../../../proto/schema/CommonProto/WarSerialization/ActiveTalentDraw.ts";

////////////////////////////////////////////////////////////////////////////////////////////////////
export async function executeAsOuterWar(war: BaseWar_Model_War.War, action: WoPlayerOpenTalentDraw, isFast: boolean): Promise<void> {
    const playerInTurn    = war.getPlayerInTurn();
    const actionExtraData = Helpers_Misc.getExisted(action.getExtraData(), Utils_ClientErrorCode.ClientErrorCode.WarOperationExecutor_PlayerOpenTalentDraw_00);
    WarOperations_Executors_Utils_Common.handleCommonExtraData({
        war,
        commonExtraData : Helpers_Misc.getExisted(actionExtraData.getCommonExtraData(), Utils_ClientErrorCode.ClientErrorCode.WarOperationExecutor_PlayerOpenTalentDraw_01),
        isFastExecute   : isFast,
    });

    if (!isFast) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatPlayerOpenedTalentDraw, playerInTurn.getPlayerIndex()));
    }

    war.updateTilesAndUnitsOnVisibilityChanged(isFast);
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export function executeAsInnerWar(war: SinglePlayerWars_War.War, _operation: WoPlayerOpenTalentDraw): WarOperations_Executors_Types.ExecutionResultForInnerWarOperation {
    void _operation;
    const allTileAppearanceInfosBeforeAction   = war.getTileMap().generateAllTileAppearanceInfos();
    const visibleThingsForEachTeamBeforeAction = war.getVisibleThingsForEachTeam();
    const playerInTurn                         = war.getPlayerInTurn();
    const ticket                               = Helpers_Misc.getExisted(
        playerInTurn.dequeuePendingTalentDrawTicket(false),
        Utils_ClientErrorCode.ClientErrorCode.WarOperationExecutor_PlayerOpenTalentDraw_02,
    );
    const offers = RogueLike_Utils.sampleInBattleTalentOffers({
        gcData              : war.getGcData(),
        player              : playerInTurn,
        choiceCount         : ticket.getChoiceCount(),
        rarityTable         : ticket.getRarityWeightMultipliers(),
        randomNumberManager : war.getRandomNumberManager(),
    });
    playerInTurn.setActiveTalentDraw(ActiveTalentDraw.fromJson({
        offerArray  : offers,
        unusedScore : ticket.getUnusedScore(),
    }), false);

    const changedThings = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
    changedThings.addPlayer(playerInTurn);

    return (extraChangedThings, operationId) => WarOperations_Executors_Utils_Common.postProcessInnerWarOperation({
        war,
        allTileAppearanceInfosBeforeAction,
        visibleThingsForEachTeamBeforeAction,
        visibilityArrayFromPathsBeforeAction : undefined,
        changedThings                        : changedThings.mergeFrom(extraChangedThings),
        thingsForMovePath                    : undefined,
        createMessage                        : commonExtraData => {
            const woContainer = new WoContainer();
            woContainer.setOperationId(operationId);

            const warOp          = woContainer.createIfNotExistsWoPlayerOpenTalentDraw();
            const extraData      = warOp.createIfNotExistsExtraData();
            extraData.setCommonExtraData(commonExtraData);

            return woContainer;
        },
    });
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export async function executeAsUnifiedWar(war: BaseWar_Model_War.War, action: WoPlayerOpenTalentDraw, isFast: boolean): Promise<void> {
    const playerInTurn = war.getPlayerInTurn();
    const ticket       = Helpers_Misc.getExisted(
        playerInTurn.dequeuePendingTalentDrawTicket(!isFast),
        Utils_ClientErrorCode.ClientErrorCode.WarOperationExecutor_PlayerOpenTalentDraw_03,
    );

    const recordedOffers = action.getRecordedOfferedTalentIdArray();
    let offers: number[];
    if ((war instanceof ReplayWar_Model_RwWar.RwWar) && (recordedOffers.length > 0)) {
        // Keep main RNG step count strictly aligned (1 tick) while honoring recorded offers for replay immunity.
        war.getRandomNumberManager().getAndTickNextNumber();
        offers = recordedOffers.concat();
    } else {
        offers = RogueLike_Utils.sampleInBattleTalentOffers({
            gcData              : war.getGcData(),
            player              : playerInTurn,
            choiceCount         : ticket.getChoiceCount(),
            rarityTable         : ticket.getRarityWeightMultipliers(),
            randomNumberManager : war.getRandomNumberManager(),
        });
    }

    playerInTurn.setActiveTalentDraw(ActiveTalentDraw.fromJson({
        offerArray  : offers,
        unusedScore : ticket.getUnusedScore(),
    }), !isFast);

    if (!isFast) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatPlayerOpenedTalentDraw, playerInTurn.getPlayerIndex()));
    }

    war.updateTilesAndUnitsOnVisibilityChanged(isFast);
}
