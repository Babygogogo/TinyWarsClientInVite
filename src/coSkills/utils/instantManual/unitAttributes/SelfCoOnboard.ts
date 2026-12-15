import {
    type AuxiliaryTypes_GridIndex,
    type Players_Player,
    AuxiliaryTypes_ChangedThingsForWarOperation,
    CoSkills_Utils_InstantManual_UnitAttributes_Conditions,
    Helpers_Misc,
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
    const changedThings  = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
    const attributes     = skillCfg.getInstantManual()?.getUnitAttributes();
    const cfg            = attributes?.getSelfCoOnboard();
    const actIsCoOnboard = cfg?.getActIsCoOnboard();
    const conditions     = attributes?.getConditions();
    if ((cfg != null) && (actIsCoOnboard != null) && (conditions != null)) {
        const war           = player.getWar();
        const playerIndex   = player.getPlayerIndex();
        const gameConfig    = war.getGcData();
        const tileMap       = war.getTileMap();
        const weatherTypeId = Helpers_Misc.getExisted(war.getWeatherManager().getCurrentWeatherType());
        for (const unit of war.getUnitMap().getAllUnits()) {
            if ((unit.getPlayerIndex() === playerIndex)     &&
                (unit.getIsCoOnboard() !== actIsCoOnboard)  &&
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
                unit.setIsCoOnboard(actIsCoOnboard);
                changedThings.addUnit(unit);

                if (!isFastExecute) {
                    unit.flushDataToView();
                }
            }
        }
    }

    return changedThings;
}
