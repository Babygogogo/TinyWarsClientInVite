import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    type AuxiliaryTypes_GridIndex,
    CoSkills_Utils_InstantManual_UnitAttributes_Conditions,
    Helpers_Misc,
    type Players_Player,
    UnitBuffs_Utils_Common,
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
    const changedThings     = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
    const attributes        = skillCfg.getInstantManual()?.getUnitAttributes();
    const cfg               = attributes?.getEnemyAddBuff();
    const unitBuffTypeId    = cfg?.getUnitBuffTypeId();
    const conditions        = attributes?.getConditions();
    if ((cfg != null) && (unitBuffTypeId != null) && (conditions != null)) {
        const war               = player.getWar();
        const playerIndexInTurn = player.getPlayerIndex();
        const teamIndex         = player.getTeamIndex();
        const turnIndex         = war.getTurnManager().getTurnIndex();
        const gameConfig        = war.getGcData();
        const tileMap           = war.getTileMap();
        const weatherTypeId     = Helpers_Misc.getExisted(war.getWeatherManager().getCurrentWeatherType());
        const turns             = cfg.getTurns();
        for (const unit of war.getUnitMap().getAllUnits()) {
            if ((unit.getTeamIndex() !== teamIndex) &&
                (CoSkills_Utils_InstantManual_UnitAttributes_Conditions.checkIsMeet({
                    conditions               : conditions,
                    unit                     : unit,
                    tileMap                  : tileMap,
                    weatherTypeId            : weatherTypeId,
                    skillUserCoGridIndexList : skillUserCoGridIndexList,
                    skillUserCoZoneRadius    : skillUserCoZoneRadius,
                    gameConfig               : gameConfig,
                    isSkillUserCoOnboard     : false,
                }))
            ) {
                if (turns > 0) {
                    unit.addBuff(UnitBuffs_Utils_Common.create({
                        buffTypeId          : unitBuffTypeId,
                        expiringTurnIndex   : turnIndex + turns,
                        expiringPlayerIndex : playerIndexInTurn,
                        extraParams         : null,
                    }), !isFastExecute);
                } else {
                    unit.addBuff(UnitBuffs_Utils_Common.create({
                        buffTypeId          : unitBuffTypeId,
                        expiringTurnIndex   : null,
                        expiringPlayerIndex : null,
                        extraParams         : null,
                    }), !isFastExecute);
                }
                changedThings.addUnit(unit);
            }
        }
    }

    return changedThings;
}
