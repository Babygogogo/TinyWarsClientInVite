import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    CoSkills_Utils_InstantManual_ChangeWeather,
    CoSkills_Utils_InstantManual_EnemyEnergy,
    CoSkills_Utils_InstantManual_FixedAreaDamage,
    CoSkills_Utils_InstantManual_SelfAddUnit,
    CoSkills_Utils_InstantManual_SelfFund,
    CoSkills_Utils_InstantManual_UnitAttributes_EnemyAddBuff,
    CoSkills_Utils_InstantManual_UnitAttributes_EnemyFuel,
    CoSkills_Utils_InstantManual_UnitAttributes_EnemyHp,
    CoSkills_Utils_InstantManual_UnitAttributes_EnemyMaterial,
    CoSkills_Utils_InstantManual_UnitAttributes_EnemyPrimaryAmmo,
    CoSkills_Utils_InstantManual_UnitAttributes_SelfActionState,
    CoSkills_Utils_InstantManual_UnitAttributes_SelfAddBuff,
    CoSkills_Utils_InstantManual_UnitAttributes_SelfCoOnboard,
    CoSkills_Utils_InstantManual_UnitAttributes_SelfFlareAmmo,
    CoSkills_Utils_InstantManual_UnitAttributes_SelfFuel,
    CoSkills_Utils_InstantManual_UnitAttributes_SelfHp,
    CoSkills_Utils_InstantManual_UnitAttributes_SelfMaterial,
    CoSkills_Utils_InstantManual_UnitAttributes_SelfPrimaryAmmo,
    CoSkills_Utils_InstantManual_UnitAttributes_SelfPromotion,
    Helpers_Misc,
    type AuxiliaryTypes_AuxiliaryTypes,
    type Players_Player,
} from "../../internal.ts";
import type { DataForUseCoSkill } from "../../proto/schema/CommonProto/Structure/DataForUseCoSkill.ts";
import type { GridIndex as ProtoGridIndex } from "../../proto/schema/CommonProto/Structure/GridIndex.ts";

export function executeInstantSkillAsOuterWar({ player, skillId, skillData, targetGridIndexes, isFastExecute }: {
    player              : Players_Player.Player;
    skillId             : number;
    // HACK: skillData本应必定非空，但由于重构CO技能配置时给部分CO新增了技能而没有相应修改进行中的对局，导致局内回放出错，因此改为允许为空
    // 为空时，相关技能将可能不会被执行；若以后发现相关对局的完整回放可以正常播放，或者直接删除相关数据，就可以改回必定非空
    skillData           : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataForUseCoSkill>;
    targetGridIndexes   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<ProtoGridIndex[]>;
    isFastExecute       : boolean;
}): void {
    const war       = player.getWar();
    const skillCfg  = Helpers_Misc.getExisted(war.getGcData().getCoSkillCfg(skillId));

    CoSkills_Utils_InstantManual_SelfFund.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_EnemyEnergy.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_SelfAddUnit.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_UnitAttributes_SelfHp.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_UnitAttributes_EnemyHp.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_UnitAttributes_SelfFuel.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_UnitAttributes_EnemyFuel.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_UnitAttributes_SelfMaterial.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_UnitAttributes_EnemyMaterial.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_UnitAttributes_SelfPrimaryAmmo.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_UnitAttributes_EnemyPrimaryAmmo.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_UnitAttributes_SelfAddBuff.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_UnitAttributes_EnemyAddBuff.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_FixedAreaDamage.executeAsOuterWar({
        skillCfg          : skillCfg,
        player            : player,
        skillData         : skillData,
        targetGridIndexes : targetGridIndexes,
        isFastExecute     : isFastExecute,
    });
    CoSkills_Utils_InstantManual_UnitAttributes_SelfPromotion.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_UnitAttributes_SelfActionState.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_UnitAttributes_SelfFlareAmmo.executeAsOuterWar({ isFastExecute : isFastExecute });
    CoSkills_Utils_InstantManual_ChangeWeather.executeAsOuterWar({
        skillCfg      : skillCfg,
        player        : player,
        skillData     : skillData,
        isFastExecute : isFastExecute,
    });
    CoSkills_Utils_InstantManual_UnitAttributes_SelfCoOnboard.executeAsOuterWar({ isFastExecute : isFastExecute });
}

export function executeInstantSkillAsInnerWar({ player, skillId, dataForUseCoSkill, targetGridIndexes }: {
    player              : Players_Player.Player;
    skillId             : number;
    dataForUseCoSkill   : DataForUseCoSkill;
    targetGridIndexes   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<ProtoGridIndex[]>;
}): AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation {
    return executeInstantSkillAsLocalWar({
        player            : player,
        skillId           : skillId,
        dataForUseCoSkill : dataForUseCoSkill,
        targetGridIndexes : targetGridIndexes,
        isFastExecute     : true,
    });
}

export function executeInstantSkillAsUnifiedWar({ player, skillId, dataForUseCoSkill, targetGridIndexes, isFastExecute }: {
    player              : Players_Player.Player;
    skillId             : number;
    dataForUseCoSkill   : DataForUseCoSkill;
    targetGridIndexes   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<ProtoGridIndex[]>;
    isFastExecute       : boolean;
}): AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation {
    return executeInstantSkillAsLocalWar({
        player            : player,
        skillId           : skillId,
        dataForUseCoSkill : dataForUseCoSkill,
        targetGridIndexes : targetGridIndexes,
        isFastExecute     : isFastExecute,
    });
}

export function executeInstantSkillAsLocalWar({ player, skillId, dataForUseCoSkill, targetGridIndexes, isFastExecute }: {
    player              : Players_Player.Player;
    skillId             : number;
    dataForUseCoSkill   : DataForUseCoSkill;
    targetGridIndexes   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<ProtoGridIndex[]>;
    isFastExecute       : boolean;
}): AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation {
    const war                       = player.getWar();
    const skillCfg                  = Helpers_Misc.getExisted(war.getGcData().getCoSkillCfg(skillId));
    const skillUserCoGridIndexList  = player.getCoGridIndexListOnMap();
    const skillUserCoZoneRadius     = player.getCoZoneRadius();
    const changedThings             = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
    changedThings
        .mergeFrom(CoSkills_Utils_InstantManual_SelfFund.executeAsLocalWar({
            skillCfg      : skillCfg,
            player        : player,
            isFastExecute : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_EnemyEnergy.executeAsLocalWar({
            skillCfg      : skillCfg,
            player        : player,
            isFastExecute : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_SelfAddUnit.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_SelfHp.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_EnemyHp.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_SelfFuel.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_EnemyFuel.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_SelfMaterial.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_EnemyMaterial.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_SelfPrimaryAmmo.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_EnemyPrimaryAmmo.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_SelfAddBuff.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_EnemyAddBuff.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_FixedAreaDamage.executeAsLocalWar({
            skillCfg          : skillCfg,
            player            : player,
            skillData         : dataForUseCoSkill,
            targetGridIndexes : targetGridIndexes,
            isFastExecute     : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_SelfPromotion.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_SelfActionState.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_SelfFlareAmmo.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_ChangeWeather.executeAsLocalWar({
            skillCfg      : skillCfg,
            player        : player,
            skillData     : dataForUseCoSkill,
            isFastExecute : isFastExecute,
        }))
        .mergeFrom(CoSkills_Utils_InstantManual_UnitAttributes_SelfCoOnboard.executeAsLocalWar({
            skillCfg                 : skillCfg,
            player                   : player,
            skillUserCoGridIndexList : skillUserCoGridIndexList,
            skillUserCoZoneRadius    : skillUserCoZoneRadius,
            isFastExecute            : isFastExecute,
        }));

    return changedThings;
}
