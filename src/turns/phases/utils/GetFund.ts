import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    CoSkills_Utils_InstantPeriodic_Fund,
    Helpers_Misc,
    Players_Constants,
    Players_Utils_Common,
    Turns_Constants,
    type Turns_Manager,
} from "../../../internal.ts";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function runAsOuterWar(turnManager: Turns_Manager.Manager, isFastExecute: boolean): void {
    // nothing to do
}

export function runAsLocalWar(turnManager: Turns_Manager.Manager, isFastExecute: boolean): AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation {
    const playerIndex = turnManager.getPlayerIndexInTurn();
    if (playerIndex === Players_Constants.PlayerIndex.Neutral) {
        return new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
    }

    const war                   = Helpers_Misc.getExisted(turnManager.getWar());
    const turnIndex             = turnManager.getTurnIndex();
    const player                = war.getPlayer(playerIndex);
    let totalIncome             = war.getTileMap().getTotalIncomeForPlayer(playerIndex);
    let totalPercentageOffset   = 0;
    if (turnIndex === Turns_Constants.TurnIndex.FirstIndex) {
        totalIncome += war.getCommonSettingManager().getPlayerRule(playerIndex).getInitialFund();
    }

    {
        const gameConfig = war.getGcData();
        for (const skillId of player.getCoCurrentSkills()) {
            const fundCfg = gameConfig.getCoSkillCfg(skillId)?.getInstantPeriodic()?.getFund();
            if (fundCfg != null) {
                totalIncome             += CoSkills_Utils_InstantPeriodic_Fund.getTotalOffset({ cfg : fundCfg, turnIndex : turnIndex });
                totalPercentageOffset   += CoSkills_Utils_InstantPeriodic_Fund.getTotalPercentageOffset({ cfg : fundCfg, turnIndex : turnIndex });
            }
        }
    }

    const fundAfterOffset   = Players_Utils_Common.getValidFund(player.getFund() + totalIncome);
    const percentageIncome  = (totalPercentageOffset !== 0) && (fundAfterOffset > 0)
        ? (fundAfterOffset * totalPercentageOffset / 100)
        : 0;
    player.setAndValidateFund(fundAfterOffset + percentageIncome, !isFastExecute);
    return new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation({ players : [player] });
}
