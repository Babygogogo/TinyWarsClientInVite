import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    type AuxiliaryTypes_GridIndex,
    CoSkills_Utils_InstantManual_UnitAttributes_Conditions,
    Helpers_Misc,
    type Players_Player,
    Units_Constants,
    Utils_ClientErrorCode,
} from "../../../../internal";
import type { CoSkillCfg } from "../../../../proto/schema/CommonProto/Config/CoSkillCfg";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function executeAsOuterWar({ isFastExecute }: {
    isFastExecute   : boolean;
}): void {
    // nothing to do
}

export function executeAsLocalWar({ skillCfg, player, skillUserCoGridIndexList, skillUserCoZoneRadius, isFastExecute }: {
    skillCfg                 : CoSkillCfg;
    player                   : Players_Player.Player;
    skillUserCoGridIndexList : AuxiliaryTypes_GridIndex.GridIndex[];
    skillUserCoZoneRadius    : number;
    isFastExecute            : boolean;
}): AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation {
    const changedThings        = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
    const attributes           = skillCfg.getInstantManual()?.getUnitAttributes();
    const cfg                  = attributes?.getSelfActionState();
    const actUnitActionStateId = cfg?.getActUnitActionStateId();
    const conditions           = attributes?.getConditions();
    if ((cfg != null) && (actUnitActionStateId != null) && (conditions != null)) {
        if ((actUnitActionStateId !== Units_Constants.ActionStateId.Acted) && (actUnitActionStateId !== Units_Constants.ActionStateId.Idle)) {
            throw Helpers_Misc.newError(`Invalid actionState: ${actUnitActionStateId}`, Utils_ClientErrorCode.ClientErrorCode.WarCoSkillHelpers_ExeSelfUnitActionState_00);
        }

        const war            = player.getWar();
        const playerIndex    = player.getPlayerIndex();
        const gameConfig     = war.getGcData();
        const tileMap        = war.getTileMap();
        const weatherTypeId  = Helpers_Misc.getExisted(war.getWeatherManager().getCurrentWeatherType());
        const conIsCoOnboard = cfg.getConIsCoOnboard();
        for (const unit of war.getUnitMap().getAllUnits()) {
            if ((unit.getPlayerIndex() === playerIndex)                                  &&
                ((conIsCoOnboard == null) || (conIsCoOnboard === unit.getIsCoOnboard())) &&
                (CoSkills_Utils_InstantManual_UnitAttributes_Conditions.checkIsMeet({
                    conditions               : conditions,
                    unit                     : unit,
                    tileMap                  : tileMap,
                    weatherTypeId            : weatherTypeId,
                    skillUserCoGridIndexList : skillUserCoGridIndexList,
                    skillUserCoZoneRadius    : skillUserCoZoneRadius,
                    gameConfig               : gameConfig,
                    isSkillUserCoOnboard     : unit.getIsCoOnboard(),
                }))
            ) {
                unit.setActionState(actUnitActionStateId);
                changedThings.addUnit(unit);

                if (!isFastExecute) {
                    unit.flushDataToView();
                }
            }
        }
    }

    return changedThings;
}
