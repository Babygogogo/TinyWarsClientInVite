import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    CoSkills_Constants,
    CoSkills_Utils_DataGeneratorForUseCoSkill,
    CoSkills_Utils_Executor,
    SinglePlayerWars_War,
    Visibilities_Utils,
    type BaseWar_Model_War,
} from "../internal.ts";

export class PlayerDataForWeaSetPlayerState {
    private readonly _playerIndex                   : number;
    private readonly _fund                          : number | null;
    private readonly _aliveState                    : number | null;
    private readonly _coId                          : number | null;
    private readonly _coEnergy                      : number | null;
    private readonly _coMaxBoardCountOffset         : number | null;
    private readonly _coBoardCostPercentageOffset   : number | null;
    private readonly _copOverridingBaseEnergy       : { value: number | null } | null;
    private readonly _scopOverridingBaseEnergy      : { value: number | null } | null;
    private readonly _coZoneRadiusOffset            : number | null;
    private readonly _isSkipTurn                    : boolean | null;
    private readonly _coUsingSkillType              : number | null;
    private readonly _activateCoSkillType           : number | null;

    public constructor({ playerIndex, fund, aliveState, coId, coEnergy, coMaxBoardCountOffset, coBoardCostPercentageOffset, copOverridingBaseEnergy, scopOverridingBaseEnergy, coZoneRadiusOffset, isSkipTurn, coUsingSkillType, activateCoSkillType }: {
        playerIndex                 : number;
        fund                        : number | null;
        aliveState                  : number | null;
        coId                        : number | null;
        coEnergy                    : number | null;
        coMaxBoardCountOffset       : number | null;
        coBoardCostPercentageOffset : number | null;
        copOverridingBaseEnergy     : { value: number | null } | null;
        scopOverridingBaseEnergy    : { value: number | null } | null;
        coZoneRadiusOffset          : number | null;
        isSkipTurn                  : boolean | null;
        coUsingSkillType            : number | null;
        activateCoSkillType         : number | null;
    }) {
        this._playerIndex                 = playerIndex;
        this._fund                        = fund;
        this._aliveState                  = aliveState;
        this._coId                        = coId;
        this._coEnergy                    = coEnergy;
        this._coMaxBoardCountOffset       = coMaxBoardCountOffset;
        this._coBoardCostPercentageOffset = coBoardCostPercentageOffset;
        this._copOverridingBaseEnergy     = copOverridingBaseEnergy;
        this._scopOverridingBaseEnergy    = scopOverridingBaseEnergy;
        this._coZoneRadiusOffset          = coZoneRadiusOffset;
        this._isSkipTurn                  = isSkipTurn;
        this._coUsingSkillType            = coUsingSkillType;
        this._activateCoSkillType         = activateCoSkillType;
    }

    public async apply(war: BaseWar_Model_War.War, isFastExecute: boolean): Promise<AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation> {
        const player = war.getPlayer(this._playerIndex);
        const changedThings = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
        {
            if (this._fund != null) {
                player.setAndValidateFund(this._fund, !isFastExecute);
                changedThings.addPlayer(player);
            }
        }
        {
            if (this._aliveState != null) {
                player.setAliveState(this._aliveState);
                changedThings.addPlayer(player);
            }
        }
        {
            if (this._coId != null) {
                player.setCoId(this._coId, !isFastExecute);
                changedThings.addPlayer(player);
            }
        }
        {
            if (this._coEnergy != null) {
                player.setAndValidateCoCurrentEnergy(this._coEnergy, !isFastExecute);
                changedThings.addPlayer(player);
            }
        }
        {
            if (this._coMaxBoardCountOffset != null) {
                player.setAndValidateCoMaxBoardCountOffset(this._coMaxBoardCountOffset);
                changedThings.addPlayer(player);
            }
        }
        {
            if (this._coBoardCostPercentageOffset != null) {
                player.setAndValidateCoBoardCostPercentageOffset(this._coBoardCostPercentageOffset);
                changedThings.addPlayer(player);
            }
        }
        {
            if (this._copOverridingBaseEnergy != null) {
                player.setCopOverridingBaseEnergy(this._copOverridingBaseEnergy.value, !isFastExecute);
                changedThings.addPlayer(player);
            }
        }
        {
            if (this._scopOverridingBaseEnergy != null) {
                player.setScopOverridingBaseEnergy(this._scopOverridingBaseEnergy.value, !isFastExecute);
                changedThings.addPlayer(player);
            }
        }
        {
            if (this._coZoneRadiusOffset != null) {
                player.setAndValidateCoZoneRadiusOffset(this._coZoneRadiusOffset);
                changedThings.addPlayer(player);
            }
        }
        {
            if (this._isSkipTurn != null) {
                player.setIsSkipTurn(this._isSkipTurn);
                changedThings.addPlayer(player);
            }
        }
        {
            if (this._coUsingSkillType != null) {
                player.setCoUsingSkillType(this._coUsingSkillType, !isFastExecute);
                changedThings.addPlayer(player);
            }
        }
        {
            const skillType = this._activateCoSkillType;
            if (skillType != null) {
                const skillIdArray = player.getCoSkills(skillType);
                for (let skillIndex = 0; skillIndex < skillIdArray.length; ++skillIndex) {
                    changedThings.mergeFrom(CoSkills_Utils_Executor.executeInstantSkillAsLocalWar({
                        player            : player,
                        skillId           : skillIdArray[skillIndex],
                        dataForUseCoSkill : CoSkills_Utils_DataGeneratorForUseCoSkill.generate({
                            war        : war,
                            player     : player,
                            skillType  : skillType,
                            skillIndex : skillIndex,
                        }),
                        targetGridIndexes : null,
                        isFastExecute     : isFastExecute,
                    }));
                }

                if (!isFastExecute) {
                    const playerIndex       = player.getPlayerIndex();
                    const gridVisualEffect  = war.getGridVisualEffect();
                    if (war instanceof SinglePlayerWars_War.War) {
                        const teamIndexes = new Set(war.getHumanPlayers().map(v => v.getTeamIndex()));
                        for (const unit of Visibilities_Utils.getAllUnitsOnMapVisibleToTeams(war, teamIndexes)) {
                            if (unit.getPlayerIndex() === playerIndex) {
                                unit.flushDataToView();

                                if (skillType === CoSkills_Constants.SkillTypeId.Power) {
                                    gridVisualEffect?.showEffectCoPowerActivation(unit.getGridIndex());
                                } else {
                                    gridVisualEffect?.showEffectCoSuperPowerActivation(unit.getGridIndex());
                                }
                            }
                        }
                    } else {
                        for (const unit of war.getUnitMap().getAllUnitsOnMap()) {
                            if (unit.getPlayerIndex() === playerIndex) {
                                unit.flushDataToView();

                                if (skillType === CoSkills_Constants.SkillTypeId.Power) {
                                    gridVisualEffect?.showEffectCoPowerActivation(unit.getGridIndex());
                                } else {
                                    gridVisualEffect?.showEffectCoSuperPowerActivation(unit.getGridIndex());
                                }
                            }
                        }
                    }
                }
            }
        }

        return changedThings;
    }
}
