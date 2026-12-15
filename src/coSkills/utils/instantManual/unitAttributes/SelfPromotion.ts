import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    type AuxiliaryTypes_GridIndex,
    CoSkills_Utils_InstantManual_UnitAttributes_Conditions,
    Helpers_Misc,
    type Players_Player,
} from "../../../../internal";
import type { CoSkillCfg } from "../../../../proto/schema/CommonProto/Config/CoSkillCfg";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function executeAsOuterWar({ isFastExecute }: {
    isFastExecute   : boolean;
}): void {
    // nothing to do
}

export function executeAsLocalWar({ skillCfg, player, skillUserCoGridIndexList, skillUserCoZoneRadius, isFastExecute }: {
    skillCfg                    : CoSkillCfg;
    player                      : Players_Player.Player;
    skillUserCoGridIndexList    : AuxiliaryTypes_GridIndex.GridIndex[];
    skillUserCoZoneRadius       : number;
    isFastExecute               : boolean;
}): AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation {
    const changedThings = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
    const attributes    = skillCfg.getInstantManual()?.getUnitAttributes();
    const cfg           = attributes?.getSelfPromotion();
    const actOffset     = cfg?.getActOffset();
    const conditions    = attributes?.getConditions();
    if ((cfg != null) && (actOffset != null) && (conditions != null)) {
        const war               = player.getWar();
        const playerIndex       = player.getPlayerIndex();
        const gameConfig        = war.getGcData();
        const tileMap           = war.getTileMap();
        const weatherTypeId     = Helpers_Misc.getExisted(war.getWeatherManager().getCurrentWeatherType());
        const maxPromotion      = gameConfig.getUnitMaxPromotion();
        const conIsCoOnboard    = cfg.getConIsCoOnboard();
        for (const unit of war.getUnitMap().getAllUnits()) {
            if ((unit.getPlayerIndex() === playerIndex)                                         &&
                ((conIsCoOnboard == null) || (conIsCoOnboard === unit.getIsCoOnboard()))        &&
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
                const currentPromotion = unit.getCurrentPromotion();
                unit.setCurrentPromotion(Math.max(
                    0,
                    Math.min(
                        maxPromotion,
                        currentPromotion + actOffset,
                    ),
                ));
                changedThings.addUnit(unit);

                if (!isFastExecute) {
                    unit.flushDataToView();
                }
            }
        }
    }

    return changedThings;
}
