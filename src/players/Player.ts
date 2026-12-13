import {
    Cos_Constants,
    Cos_Utils,
    CoSkills_Constants,
    CoSkills_Types,
    CoSkills_Utils_Common,
    CoSkills_Utils_Persistent_SelfCoEnergy,
    CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Cost,
    GridMarks_Utils,
    Helpers_Collection,
    Helpers_Misc,
    Notifications_Dispatcher,
    Numbers_Constants,
    Numbers_Utils,
    Players_Constants,
    Players_Utils_Common,
    RogueLike_Utils,
    Users_Model,
    Utils_ClientErrorCode,
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_GridIndex,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
    type Players_Player,
} from "../internal.ts";

import type { CoBasicCfg } from "../proto/schema/CommonProto/Config/CoBasicCfg.ts";
import { OwnedTalentData } from "../proto/schema/CommonProto/RogueLike/OwnedTalentData.ts";
import type { GridIdAndMarkTypeId } from "../proto/schema/CommonProto/Structure/GridIdAndMarkTypeId.ts";
import type { ActiveTalentDraw } from "../proto/schema/CommonProto/WarSerialization/ActiveTalentDraw.ts";
import type { PlayerAttributeBonus, PlayerAttributeBonusJson } from "../proto/schema/CommonProto/WarSerialization/PlayerAttributeBonus.ts";
import { SerialPlayer } from "../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts";
import { TalentDrawTicket } from "../proto/schema/CommonProto/WarSerialization/TalentDrawTicket.ts";

export class Player implements Players_Player.Player {
    private _playerIndex?                           : number;
    private _fund                                   = 0;
    private _hasVotedForDraw?                       : boolean;
    private _aliveState?                            : Players_Constants.AliveStateId;
    private _restTimeToBoot?                        : number;
    private _userId?                                : number | null;
    private _unitAndTileSkinId?                     : number;
    private _coId                                   = 0;
    private _coCurrentEnergy                        = 0;
    private _coUsingSkillType                       = CoSkills_Constants.SkillTypeId.Passive;
    private _coIsDestroyedInTurn?                   : boolean;
    private _coPowerActivatedCount?                 : number;
    private _watchOngoingSrcUserIds?                : Set<number>;
    private _watchRequestSrcUserIds?                : Set<number>;
    private readonly _markedGridList                = new Array<GridIdAndMarkTypeId>();
    private readonly _hiddenGridMarkTypeIdList      = new Array<number>();
    private _isSkipTurn                             = false;
    private _coMaxBoardCountOffset                  = 0;
    private _coBoardCostPercentageOffset            = 0;
    private _copOverridingBaseEnergy                : number | null = null;
    private _scopOverridingBaseEnergy               : number | null = null;
    private _coZoneRadiusOffset                     = 0;
    private readonly _additionalPassiveSkillIdList  = new Array<number>();
    private readonly _additionalCopSkillIdList      = new Array<number>();
    private readonly _additionalScopSkillIdList     = new Array<number>();
    private readonly _ownedTalentArray              = new Array<OwnedTalentData>();
    private readonly _pendingTalentDrawTicketArray  = new Array<TalentDrawTicket>();
    private _activeTalentDraw                       : ActiveTalentDraw | null = null;
    private _skippedTalentDrawScore                 = 0;

    private _war?                               : BaseWar_Model_War.War;

    public init(data: SerialPlayer, gcData: GameConfigs_GameConfig.GameConfig, needUpdateView: boolean): void {
        const coId = data.getCoId();
        if (gcData.getCoBasicCfg(coId) == null) {
            throw Helpers_Misc.newError(`Invalid coId: ${coId}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_01);
        }

        const fund              = data.getFund();
        const hasVotedForDraw   = data.getHasVotedForDraw();
        const aliveState        = data.getAliveState();
        if ((aliveState !== Players_Constants.AliveStateId.Alive) &&
            (aliveState !== Players_Constants.AliveStateId.Dead)  &&
            (aliveState !== Players_Constants.AliveStateId.Dying)
        ) {
            throw Helpers_Misc.newError(`Invalid aliveState: ${aliveState}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_02);
        }

        const playerIndex = data.getPlayerIndex();
        if ((playerIndex > Players_Constants.PlayerIndex.Max)   ||
            (playerIndex < Players_Constants.PlayerIndex.Neutral)
        ) {
            throw Helpers_Misc.newError(`Invalid playerIndex: ${playerIndex}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_03);
        }

        const restTimeToBoot        = data.getRestTimeToBoot();
        const coIsDestroyedInTurn   = data.getCoIsDestroyedInTurn();
        const unitAndTileSkinId     = data.getUnitAndTileSkinId();
        if (((unitAndTileSkinId === 0) && (playerIndex !== Players_Constants.PlayerIndex.Neutral))  ||
            ((unitAndTileSkinId !== 0) && (playerIndex === Players_Constants.PlayerIndex.Neutral))
        ) {
            throw Helpers_Misc.newError(`Invalid unitAndTileSkinId: ${unitAndTileSkinId}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_06);
        }

        const coUsingSkillType  = data.getCoUsingSkillType();
        if ((coUsingSkillType !== CoSkills_Constants.SkillTypeId.Passive)  &&
            (coUsingSkillType !== CoSkills_Constants.SkillTypeId.Power)    &&
            (coUsingSkillType !== CoSkills_Constants.SkillTypeId.SuperPower)
        ) {
            throw Helpers_Misc.newError(`Invalid coUsingSkillType: ${coUsingSkillType}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_08);
        }

        // if (((coUsingSkillType === CoSkillType.Power)       && (!(coConfig.powerSkills || []).length))      ||
        //     ((coUsingSkillType === CoSkillType.SuperPower)  && (!(coConfig.superPowerSkills || []).length))
        // ) {
        //     throw Helpers.newError(`Invalid coUsingSkillType: ${coUsingSkillType}`, ClientErrorCode.BwPlayer_Init_09);
        // }

        const coCurrentEnergy = data.getCoCurrentEnergy() || 0;
        // if (coCurrentEnergy > WarCommonHelpers.getCoMaxEnergy(coConfig)) {
        //     throw Helpers.newError(`Invalid coCurrentEnergy: ${coCurrentEnergy}`, ClientErrorCode.BwPlayer_Init_10);
        // }

        // if ((playerIndex === GameConfig.WarNeutralPlayerIndex) &&
        //     (aliveState !== PlayerAliveState.Alive)
        // ) {
        //     throw Helpers.newError(`The neutral player is not alive.`, ClientErrorCode.BwPlayer_Init_11);
        // }

        this._setFund(fund, needUpdateView);
        this.setHasVotedForDraw(hasVotedForDraw);
        this.setAliveState(aliveState);
        this._setPlayerIndex(playerIndex);
        this.setRestTimeToBoot(restTimeToBoot);
        this.setCoUsingSkillType(coUsingSkillType, needUpdateView);
        this.setCoIsDestroyedInTurn(coIsDestroyedInTurn);
        this.setUserId(data.getUserId() ?? null);
        this._setUnitAndTileSkinId(unitAndTileSkinId);
        this.setCoId(coId, needUpdateView);
        this._setCoCurrentEnergy(coCurrentEnergy, needUpdateView);
        this._setCoPowerActivatedCount(data.getCoPowerActivatedCount());
        this.setWatchOngoingSrcUserIds(data.getWatchOngoingSrcUserIdArray() || []);
        this.setWatchRequestSrcUserIds(data.getWatchRequestSrcUserIdArray() || []);
        this.setGridMarkList(data.getMarkedGridArray());
        this._setHiddenGridMarkTypeIdList(data.getHiddenGridMarkTypeIdArray());
        this.setIsSkipTurn(data.getIsSkipTurn());

        const playerAttributeBonus = data.getPlayerAttributeBonus();
        this.setCoMaxBoardCountOffset(playerAttributeBonus?.getCoMaxBoardCountOffset() ?? 0);
        this.setCoBoardCostPercentageOffset(playerAttributeBonus?.getCoBoardCostPercentageOffset() ?? 0);
        this.setCopOverridingBaseEnergy(playerAttributeBonus?.getCopOverridingBaseEnergy() ?? null, needUpdateView);
        this.setScopOverridingBaseEnergy(playerAttributeBonus?.getScopOverridingBaseEnergy() ?? null, needUpdateView);
        this.setCoZoneRadiusOffset(playerAttributeBonus?.getCoZoneRadiusOffset() ?? 0);
        this.setAdditionalPassiveSkillIdList(playerAttributeBonus?.getAdditionalPassiveSkillIdList() ?? [], gcData);
        this.setAdditionalCopSkillIdList(playerAttributeBonus?.getAdditionalCopSkillIdList() ?? [], needUpdateView, gcData);
        this.setAdditionalScopSkillIdList(playerAttributeBonus?.getAdditionalScopSkillIdList() ?? [], needUpdateView, gcData);

        this.setOwnedTalentArray(data.getOwnedTalentArray(), needUpdateView);
        this.setPendingTalentDrawTicketArray(data.getPendingTalentDrawTicketArray(), needUpdateView);
        this.setActiveTalentDraw(data.getActiveTalentDraw(), needUpdateView);
        this.setSkippedTalentDrawScore(data.getSkippedTalentDrawScore(), needUpdateView);
    }

    public startRunning(war: BaseWar_Model_War.War): void {
        this._setWar(war);
    }

    public serialize(): SerialPlayer {
        return SerialPlayer.fromJson({
            playerIndex                 : this.getPlayerIndex(),
            fund                        : this.getFund(),
            hasVotedForDraw             : this.getHasVotedForDraw(),
            aliveState                  : this.getAliveState(),
            restTimeToBoot              : this.getRestTimeToBoot(),
            coUsingSkillType            : this.getCoUsingSkillType(),
            coIsDestroyedInTurn         : this.getCoIsDestroyedInTurn(),
            unitAndTileSkinId           : this.getUnitAndTileSkinId(),
            userId                      : this.getUserId(),
            coId                        : this.getCoId(),
            coCurrentEnergy             : this.getCoCurrentEnergy(),
            coPowerActivatedCount       : this.getCoPowerActivatedCount(),
            watchRequestSrcUserIdArray  : [...(this.getWatchRequestSrcUserIds() || [])],
            watchOngoingSrcUserIdArray  : [...(this.getWatchOngoingSrcUserIds() || [])],
            markedGridArray             : this.getGridMarkList().map(v => v.toJson()),
            hiddenGridMarkTypeIdArray   : this.getHiddenGridMarkTypeIdList().concat(),
            isSkipTurn                  : this.getIsSkipTurn(),
            deprecatedMarkedGridIdArray : [],
            playerAttributeBonus        : this._serializePlayerAttributeBonus(),
            ownedTalentArray            : this._ownedTalentArray.map(v => v.toJson()),
            pendingTalentDrawTicketArray: this._pendingTalentDrawTicketArray.map(v => v.toJson()),
            activeTalentDraw            : this._activeTalentDraw?.toJson() ?? null,
            skippedTalentDrawScore      : this._skippedTalentDrawScore,
        });
    }
    public serializeForTeamIndexes(teamIndexes: Set<number>): SerialPlayer {
        return SerialPlayer.fromJson({
            playerIndex                 : this.getPlayerIndex(),
            fund                        : teamIndexes.has(this.getTeamIndex()) || (!this.getWar().getFogMap().checkHasFogCurrently()) ? this.getFund() : 0,
            hasVotedForDraw             : this.getHasVotedForDraw(),
            aliveState                  : this.getAliveState(),
            restTimeToBoot              : this.getRestTimeToBoot(),
            coUsingSkillType            : this.getCoUsingSkillType(),
            coIsDestroyedInTurn         : this.getCoIsDestroyedInTurn(),
            unitAndTileSkinId           : this.getUnitAndTileSkinId(),
            userId                      : this.getUserId(),
            coId                        : this.getCoId(),
            coCurrentEnergy             : this.getCoCurrentEnergy(),
            coPowerActivatedCount       : this.getCoPowerActivatedCount(),
            watchRequestSrcUserIdArray  : [...(this.getWatchRequestSrcUserIds() || [])],
            watchOngoingSrcUserIdArray  : [...(this.getWatchOngoingSrcUserIds() || [])],
            markedGridArray             : this.getGridMarkListForTeams(teamIndexes).map(v => v.toJson()),
            hiddenGridMarkTypeIdArray   : this.getHiddenGridMarkTypeIdListForTeams(teamIndexes).concat(),
            isSkipTurn                  : this.getIsSkipTurn(),
            deprecatedMarkedGridIdArray : [],
            playerAttributeBonus        : this._serializePlayerAttributeBonus(),
            ownedTalentArray            : this._ownedTalentArray.map(v => v.toJson()),
            pendingTalentDrawTicketArray: this._pendingTalentDrawTicketArray.map(v => v.toJson()),
            activeTalentDraw            : this._activeTalentDraw?.toJson() ?? null,
            skippedTalentDrawScore      : this._skippedTalentDrawScore,
        });
    }
    public serializeForCreateSfw(): SerialPlayer {
        const war                   = this.getWar();
        const playerIndex           = this.getPlayerIndex();
        const teamIndexes           = war.getPlayerManager().getWatcherTeamIndexesForSelf();
        const shouldShowFund        = (war.getShouldSerializeFullInfoForFreeModeGames()) || (!war.getFogMap().checkHasFogCurrently()) || (teamIndexes.has(this.getTeamIndex()));
        return SerialPlayer.fromJson({
            playerIndex                 : playerIndex,
            fund                        : shouldShowFund ? this.getFund() : 0,
            hasVotedForDraw             : this.getHasVotedForDraw(),
            aliveState                  : this.getAliveState(),
            restTimeToBoot              : this.getRestTimeToBoot(),
            coUsingSkillType            : this.getCoUsingSkillType(),
            coIsDestroyedInTurn         : this.getCoIsDestroyedInTurn(),
            unitAndTileSkinId           : this.getUnitAndTileSkinId(),
            userId                      : playerIndex > 0 ? Users_Model.getSelfUserId() : null,
            coId                        : this.getCoId(),
            coCurrentEnergy             : this.getCoCurrentEnergy(),
            coPowerActivatedCount       : this.getCoPowerActivatedCount(),
            watchRequestSrcUserIdArray  : [],
            watchOngoingSrcUserIdArray  : [],
            markedGridArray             : this.getGridMarkList().map(v => v.toJson()),
            hiddenGridMarkTypeIdArray   : this.getHiddenGridMarkTypeIdList().concat(),
            isSkipTurn                  : this.getIsSkipTurn(),
            deprecatedMarkedGridIdArray : [],
            playerAttributeBonus        : this._serializePlayerAttributeBonus(),
            ownedTalentArray            : this._ownedTalentArray.map(v => v.toJson()),
            pendingTalentDrawTicketArray: this._pendingTalentDrawTicketArray.map(v => v.toJson()),
            activeTalentDraw            : this._activeTalentDraw?.toJson() ?? null,
            skippedTalentDrawScore      : this._skippedTalentDrawScore,
        });
    }
    public serializeForCreateMfr(): SerialPlayer {
        const war                   = this.getWar();
        const playerIndex           = this.getPlayerIndex();
        const teamIndexes           = war.getPlayerManager().getWatcherTeamIndexesForSelf();
        const shouldShowFund        = (war.getShouldSerializeFullInfoForFreeModeGames()) || (!war.getFogMap().checkHasFogCurrently()) || (teamIndexes.has(this.getTeamIndex()));
        return SerialPlayer.fromJson({
            playerIndex                 : playerIndex,
            fund                        : shouldShowFund ? this.getFund() : 0,
            hasVotedForDraw             : this.getHasVotedForDraw(),
            aliveState                  : this.getAliveState(),
            restTimeToBoot              : this.getRestTimeToBoot(),
            coUsingSkillType            : this.getCoUsingSkillType(),
            coIsDestroyedInTurn         : this.getCoIsDestroyedInTurn(),
            unitAndTileSkinId           : playerIndex,
            userId                      : playerIndex > 0 ? Users_Model.getSelfUserId() : null,
            coId                        : this.getCoId(),
            coCurrentEnergy             : this.getCoCurrentEnergy(),
            coPowerActivatedCount       : this.getCoPowerActivatedCount(),
            watchRequestSrcUserIdArray  : [],
            watchOngoingSrcUserIdArray  : [],
            markedGridArray             : this.getGridMarkList().map(v => v.toJson()),
            hiddenGridMarkTypeIdArray   : this.getHiddenGridMarkTypeIdList().concat(),
            isSkipTurn                  : this.getIsSkipTurn(),
            deprecatedMarkedGridIdArray : [],
            playerAttributeBonus        : this._serializePlayerAttributeBonus(),
            ownedTalentArray            : this._ownedTalentArray.map(v => v.toJson()),
            pendingTalentDrawTicketArray: this._pendingTalentDrawTicketArray.map(v => v.toJson()),
            activeTalentDraw            : this._activeTalentDraw?.toJson() ?? null,
            skippedTalentDrawScore      : this._skippedTalentDrawScore,
        });
    }
    private _serializePlayerAttributeBonus(): PlayerAttributeBonusJson | null {
        const coMaxBoardCountOffset         = this.getCoMaxBoardCountOffset();
        const coBoardCostPercentageOffset   = this.getCoBoardCostPercentageOffset();
        const copOverridingBaseEnergy       = this.getCopOverridingBaseEnergy();
        const scopOverridingBaseEnergy      = this.getScopOverridingBaseEnergy();
        const coZoneRadiusOffset            = this.getCoZoneRadiusOffset();
        const additionalPassiveSkillIdList  = this._additionalPassiveSkillIdList;
        const additionalCopSkillIdList      = this._additionalCopSkillIdList;
        const additionalScopSkillIdList     = this._additionalScopSkillIdList;
        if ((coMaxBoardCountOffset === 0)               &&
            (coBoardCostPercentageOffset === 0)         &&
            (copOverridingBaseEnergy == null)           &&
            (scopOverridingBaseEnergy == null)          &&
            (coZoneRadiusOffset === 0)                  &&
            (!additionalPassiveSkillIdList.length)      &&
            (!additionalCopSkillIdList.length)          &&
            (!additionalScopSkillIdList.length)
        ) {
            return null;
        }

        const bonus: PlayerAttributeBonusJson = {
            additionalPassiveSkillIdList : additionalPassiveSkillIdList.concat(),
            additionalCopSkillIdList     : additionalCopSkillIdList.concat(),
            additionalScopSkillIdList    : additionalScopSkillIdList.concat(),
        };
        if (coMaxBoardCountOffset !== 0) {
            bonus.coMaxBoardCountOffset = coMaxBoardCountOffset;
        }
        if (coBoardCostPercentageOffset !== 0) {
            bonus.coBoardCostPercentageOffset = coBoardCostPercentageOffset;
        }
        if (copOverridingBaseEnergy != null) {
            bonus.copOverridingBaseEnergy = copOverridingBaseEnergy;
        }
        if (scopOverridingBaseEnergy != null) {
            bonus.scopOverridingBaseEnergy = scopOverridingBaseEnergy;
        }
        if (coZoneRadiusOffset !== 0) {
            bonus.coZoneRadiusOffset = coZoneRadiusOffset;
        }
        return bonus;
    }

    public getWar(): BaseWar_Model_War.War {
        return Helpers_Misc.getExisted(this._war);
    }
    public getWar2(): BaseWar_Model_War.War | undefined {
        return this._war;
    }
    private _setWar(war: BaseWar_Model_War.War): void {
        this._war = war;
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public getFund(): number {
        return this._fund;
    }

    private _setFund(fund: number, needUpdateView: boolean): void {
        if (!Players_Utils_Common.checkIsValidFund(fund)) {
            throw Helpers_Misc.newError(`Invalid fund: ${fund}`);
        }

        if (this.getFund() !== fund) {
            this._fund = fund;

            if ((needUpdateView) && (this.getWar2()?.getView())) {
                Notifications_Dispatcher.dispatch("BwPlayerFundChanged", { player : this });
            }
        }
    }

    public setAndValidateFund(fund: number, needUpdateView: boolean): void {
        this._setFund(Players_Utils_Common.getValidFund(fund), needUpdateView);
    }

    public addAndValidateFund(offset: number, needUpdateView: boolean): void {
        if (offset == 0) {
            return;
        }

        const minFund       = Players_Constants.Fund.MinFund;
        const maxFund       = Players_Constants.Fund.MaxFund;
        const currentFund   = this.getFund();
        if (((offset > 0) && (currentFund < maxFund)) ||
            ((offset < 0) && (currentFund > minFund))
        ) {
            this.setAndValidateFund(Numbers_Utils.getValueInRange({
                minValue : minFund,
                maxValue : maxFund,
                rawValue : currentFund + offset,
            }), needUpdateView);
        }
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public setHasVotedForDraw(voted: boolean): void {
        this._hasVotedForDraw = voted;
    }
    public getHasVotedForDraw(): boolean {
        return Helpers_Misc.getExisted(this._hasVotedForDraw);
    }

    public setAliveState(alive: Players_Constants.AliveStateId): void {
        this._aliveState = alive;
    }
    public getAliveState(): Players_Constants.AliveStateId {
        return Helpers_Misc.getExisted(this._aliveState);
    }

    private _setPlayerIndex(index: number): void {
        this._playerIndex = index;
    }
    public getPlayerIndex(): number {
        return Helpers_Misc.getExisted(this._playerIndex);
    }
    public checkIsNeutral(): boolean {
        return this.getPlayerIndex() === Players_Constants.PlayerIndex.Neutral;
    }

    public getTeamIndex(): number {
        return this.getWar().getCommonSettingManager().getPlayerRule(this.getPlayerIndex()).getTeamIndex();
    }

    public setRestTimeToBoot(seconds: number): void {
        this._restTimeToBoot = seconds;
    }
    public getRestTimeToBoot(): number {
        return Helpers_Misc.getExisted(this._restTimeToBoot);
    }

    public setWatchOngoingSrcUserIds(list: number[]): void {
        this._watchOngoingSrcUserIds = new Set(list);
    }
    public getWatchOngoingSrcUserIds(): Set<number> {
        return Helpers_Misc.getExisted(this._watchOngoingSrcUserIds);
    }
    public addWatchOngoingSrcUserId(userId: number): void {
        this.getWatchOngoingSrcUserIds().add(userId);
    }
    public removeWatchOngoingSrcUserId(userId: number): void {
        this.getWatchOngoingSrcUserIds().delete(userId);
    }

    public setWatchRequestSrcUserIds(list: number[]): void {
        this._watchRequestSrcUserIds = new Set(list);
    }
    public getWatchRequestSrcUserIds(): Set<number> {
        return Helpers_Misc.getExisted(this._watchRequestSrcUserIds);
    }
    public addWatchRequestSrcUserId(userId: number): void {
        this.getWatchRequestSrcUserIds().add(userId);
    }
    public removeWatchRequestSrcUserId(userId: number): void {
        this.getWatchRequestSrcUserIds().delete(userId);
    }

    ////////////////////////////////////////////////////////////////////////////////
    // Functions for marker.
    ////////////////////////////////////////////////////////////////////////////////
    public setGridMarkList(newMarkedGridList: GridIdAndMarkTypeId[]): void {
        const list  = this.getGridMarkList();
        list.length = 0;

        for (const gridId of newMarkedGridList) {
            list.push(gridId);
        }
    }
    public getGridMarkList(): GridIdAndMarkTypeId[] {
        return this._markedGridList;
    }
    public getGridMarkListForTeams(teamIndexes: Set<number>): GridIdAndMarkTypeId[] {
        return teamIndexes.has(this.getTeamIndex())
            ? this.getGridMarkList()
            : [];
    }
    public getMarkTypeId(gridId: number): AuxiliaryTypes_AuxiliaryTypes.Undefinable<number> {
        for (const data of this.getGridMarkList()) {
            if (data.getGridId() === gridId) {
                return data.getMarkTypeId();
            }
        }

        return undefined;
    }
    public addGridMark(gridId: number, markTypeId: number): boolean {
        const isAdded = GridMarks_Utils.addGridMark(this.getGridMarkList(), gridId, markTypeId);
        if (isAdded) {
            Notifications_Dispatcher.dispatch("GridMarkAdded", {
                war    : this.getWar(),
                gridId : gridId,
            });
        }
        return isAdded;
    }
    public deleteGridMark(gridId: number): boolean {
        const isDeleted = GridMarks_Utils.deleteGridMark(this.getGridMarkList(), gridId);
        if (isDeleted) {
            Notifications_Dispatcher.dispatch("GridMarkDeleted", {
                war    : this.getWar(),
                gridId : gridId,
            });
        }
        return isDeleted;
    }
    public updateGridMarkList(gridIdArrayForAddMark: number[], gridIdArrayForDeleteMark: number[], markTypeId: number): void {
        GridMarks_Utils.updateGridMarkList(this.getGridMarkList(), gridIdArrayForAddMark, gridIdArrayForDeleteMark, markTypeId);

        Notifications_Dispatcher.dispatch("GridMarkListChanged", {
            war : this.getWar(),
        });
    }

    private _setHiddenGridMarkTypeIdList(newHiddenGridMarkTypeIdList: number[]): void {
        const list  = this.getHiddenGridMarkTypeIdList();
        list.length = 0;
        list.push(...newHiddenGridMarkTypeIdList);
    }
    public updateHiddenGridMarkTypeIdList(playerIndexes: number[]): void {
        if (!Helpers_Collection.checkIsSameSet(new Set(playerIndexes), new Set(this.getHiddenGridMarkTypeIdList()))) {
            this._setHiddenGridMarkTypeIdList(playerIndexes);

            Notifications_Dispatcher.dispatch("BwPlayerPlayerIndexArrayForShowMarkedGridUpdated", {
                player : this,
            });
        }
    }
    public getHiddenGridMarkTypeIdList(): number[] {
        return this._hiddenGridMarkTypeIdList;
    }
    public getHiddenGridMarkTypeIdListForTeams(teamIndexes: Set<number>): number[] {
        return teamIndexes.has(this.getTeamIndex())
            ? this.getHiddenGridMarkTypeIdList()
            : [];
    }

    ////////////////////////////////////////////////////////////////////////////////
    // Functions for skip turn.
    ////////////////////////////////////////////////////////////////////////////////
    public setIsSkipTurn(isSkipTurn: boolean): void {
        this._isSkipTurn = isSkipTurn;
    }
    public getIsSkipTurn(): boolean {
        return this._isSkipTurn;
    }

    public setUserId(id: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): void {
        this._userId = id;
    }
    public getUserId(): number | null {
        return Helpers_Misc.getDefined(this._userId, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_GetUserId_00);
    }

    private _setUnitAndTileSkinId(unitAndTileSkinId: number): void {
        this._unitAndTileSkinId = unitAndTileSkinId;
    }
    public getUnitAndTileSkinId(): number {
        return Helpers_Misc.getExisted(this._unitAndTileSkinId);
    }

    public async getNickname(): Promise<string> {
        const userId = this.getUserId();
        return (userId == null)
            ?  `A.I.`
            : await Users_Model.getUserNickname(userId) || `??`;
    }

    public getCoId(): number {
        return this._coId;
    }
    public setCoId(coId: number, needUpdateView: boolean): void {
        if (this.getCoId() !== coId) {
            this._coId = coId;

            if ((needUpdateView) && (this.getWar2()?.getView())) {
                Notifications_Dispatcher.dispatch("BwCoIdChanged", { player : this });
            }
        }
    }
    public getCoCategoryId(): number {
        return Helpers_Misc.getExisted(this.getWar().getGcData().getCoBasicCfg(this.getCoId())?.getCoCategoryId());
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _setCoCurrentEnergy(energy: number, needUpdateView: boolean): void {
        if (!Cos_Utils.checkIsValidEnergy(energy)) {
            throw Helpers_Misc.newError(`Invalid energy: ${energy}`);
        }

        if (this.getCoCurrentEnergy() !== energy) {
            this._coCurrentEnergy = energy;

            if ((needUpdateView) && (this.getWar2()?.getView())) {
                Notifications_Dispatcher.dispatch("BwCoEnergyChanged");
            }
        }
    }
    public setAndValidateCoCurrentEnergy(energy: number, needUpdateView: boolean): void {
        this._setCoCurrentEnergy(Cos_Utils.getValidEnergy(energy), needUpdateView);
    }
    public addAndValidateCoCurrentEnergy(offset: number, needUpdateView: boolean): void {
        if (offset === 0) {
            return;
        }

        const minEnergy     = 0;
        const maxEnergy     = this.getCoMaxEnergy();
        const currentEnergy = this.getCoCurrentEnergy();
        if (((offset > 0) && (currentEnergy < maxEnergy)) ||
            ((offset < 0) && (currentEnergy > minEnergy))
        ) {
            this.setAndValidateCoCurrentEnergy(Numbers_Utils.getValueInRange({
                minValue : minEnergy,
                maxValue : maxEnergy,
                rawValue : currentEnergy + offset,
            }), needUpdateView);
        }
    }

    public getCoCurrentEnergy(): number {
        return this._coCurrentEnergy;
    }
    public getCoMaxEnergy(): number {
        const cfg               = this.getCoBasicCfg();
        const expansionArray    = cfg.getZoneExpansionEnergyList();
        return this._getCoRevisedRequiredEnergy(Math.max(
            0,
            expansionArray[expansionArray.length - 1] ?? 0,
            this.getCopOverridingBaseEnergy() ?? cfg.getPowerEnergy() ?? 0,
            this.getScopOverridingBaseEnergy() ?? cfg.getSuperPowerEnergy() ?? 0,
        ));
    }
    public getCoZoneExpansionEnergyList(): number[] | null {
        const cfg = this.getCoBasicCfg();
        return cfg ? cfg.getZoneExpansionEnergyList() : null;
    }
    public getCoPowerEnergy(): number | null {
        const energy = this.getCopOverridingBaseEnergy() ?? this.getCoBasicCfg().getPowerEnergy();
        if ((energy == null) || (energy < 0)) {
            return null;
        } else {
            return this._getCoRevisedRequiredEnergy(energy);
        }
    }
    public getCoSuperPowerEnergy(): number | null {
        const energy = this.getScopOverridingBaseEnergy() ?? this.getCoBasicCfg().getSuperPowerEnergy();
        if ((energy == null) || (energy < 0)) {
            return null;
        } else {
            return this._getCoRevisedRequiredEnergy(energy);
        }
    }
    private _getCoRevisedRequiredEnergy(rawRequiredEnergy: number): number {
        const cfg = this.getCoBasicCfg().getCoEnergyRequirementParams();
        return Numbers_Utils.getValueInInt32(rawRequiredEnergy * (Math.min(cfg[1], this.getCoPowerActivatedCount()) * cfg[0] + 100) / 100);
    }

    public getCoEnergyType(): Cos_Constants.EnergyTypeId {
        return this.getCoBasicCfg().getCoEnergyTypeId();
    }
    public getCoPowerActivatedCount(): number {
        return Helpers_Misc.getExisted(this._coPowerActivatedCount, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_GetCoPowerActivatedCount_00);
    }
    private _setCoPowerActivatedCount(count: number): void {
        this._coPowerActivatedCount = count;
    }

    public getCoZoneRadius(): number {
        const cfg       = this.getCoBasicCfg();
        const energy    = this.getCoCurrentEnergy();
        let radius      = cfg.getZoneRadius();
        for (const e of cfg.getZoneExpansionEnergyList()) {
            if (energy >= e) {
                ++radius;
            }
        }

        return Numbers_Utils.getValueInRange({
            minValue : 0,
            maxValue : Numbers_Constants.MaxInt32,
            rawValue : Math.floor(radius + this.getCoZoneRadiusOffset() + this.getWar().getWarEventManager().getOpaCoZoneRadiusModifier(this.getPlayerIndex())),
        });
    }
    public getCoGridIndexListOnMap(): AuxiliaryTypes_GridIndex.GridIndex[] {
        return this.getWar().getUnitMap().getCoGridIndexListOnMap(this.getPlayerIndex());
    }
    public getVisibleCoGridIndexArrayOnMap(observerTeamIndexSet: Set<number>): AuxiliaryTypes_GridIndex.GridIndex[] {
        return this.getWar().getUnitMap().getVisibleCoGridIndexArrayOnMap(this.getPlayerIndex(), observerTeamIndexSet);
    }

    public checkIsInCoZone(targetGridIndex: AuxiliaryTypes_GridIndex.GridIndex, coGridIndexOnMap: AuxiliaryTypes_GridIndex.GridIndex[]): boolean {
        return targetGridIndex.getMinDistance(coGridIndexOnMap) <= this.getCoZoneRadius();
    }

    public getCoUsingSkillType(): CoSkills_Constants.SkillTypeId {
        return this._coUsingSkillType;
    }
    public setCoUsingSkillType(skillType: CoSkills_Constants.SkillTypeId, needUpdateView: boolean): void {
        if (this.getCoUsingSkillType() !== skillType) {
            this._coUsingSkillType = skillType;

            if ((needUpdateView) && (this.getWar2()?.getView())) {
                Notifications_Dispatcher.dispatch("BwCoUsingSkillTypeChanged");
            }
        }
    }
    public getCoCurrentSkills(): number[] {
        return this.getCoSkills(this.getCoUsingSkillType());
    }
    public getCoSkills(skillType: CoSkills_Constants.SkillTypeId): number[] {
        const cfg = this.getCoBasicCfg();
        switch (skillType) {
            case CoSkills_Constants.SkillTypeId.Passive      : return this._mergeCoSkills(cfg.getPassiveSkillIds() || [], this._additionalPassiveSkillIdList);
            case CoSkills_Constants.SkillTypeId.Power        : return this._mergeCoSkills(cfg.getPowerSkillIds() || [], this._additionalCopSkillIdList);
            case CoSkills_Constants.SkillTypeId.SuperPower   : return this._mergeCoSkills(cfg.getSuperPowerSkillIds() || [], this._additionalScopSkillIdList);
            default                                          : throw Helpers_Misc.newError(`Invalid skillType: ${skillType}`);
        }
    }
    private _mergeCoSkills(baseSkills: number[], additionalSkills: number[]): number[] {
        return additionalSkills.length
            ? [...baseSkills, ...additionalSkills].reverse()
            : baseSkills.toReversed();
    }
    public getPowerSkillTargetsCount(skillType: CoSkills_Constants.SkillTypeId): number {
        if ((skillType !== CoSkills_Constants.SkillTypeId.Power) &&
            (skillType !== CoSkills_Constants.SkillTypeId.SuperPower)
        ) {
            throw Helpers_Misc.newError(`Invalid skillType: ${skillType}`);
        }

        return CoSkills_Utils_Common.getPowerSkillTargetsCountBySkillIds(this.getWar().getGcData(), this.getCoSkills(skillType));
    }
    public getMaxSinglePowerSkillTargetsCount(skillType: CoSkills_Constants.SkillTypeId): number {
        if ((skillType !== CoSkills_Constants.SkillTypeId.Power) &&
            (skillType !== CoSkills_Constants.SkillTypeId.SuperPower)
        ) {
            throw Helpers_Misc.newError(`Invalid skillType: ${skillType}`);
        }

        return CoSkills_Utils_Common.getMaxSinglePowerSkillTargetsCountBySkillIds(this.getWar().getGcData(), this.getCoSkills(skillType));
    }
    public getPowerSkillTargetsCountList(skillType: CoSkills_Constants.SkillTypeId): number[] {
        if ((skillType !== CoSkills_Constants.SkillTypeId.Power) &&
            (skillType !== CoSkills_Constants.SkillTypeId.SuperPower)
        ) {
            throw Helpers_Misc.newError(`Invalid skillType: ${skillType}`);
        }

        return CoSkills_Utils_Common.getPowerSkillTargetsCountListBySkillIds(this.getWar().getGcData(), this.getCoSkills(skillType));
    }
    public getPowerSkillTargetRadius(skillType: CoSkills_Constants.SkillTypeId, targetIndex = 0): number {
        if ((skillType !== CoSkills_Constants.SkillTypeId.Power) &&
            (skillType !== CoSkills_Constants.SkillTypeId.SuperPower)
        ) {
            throw Helpers_Misc.newError(`Invalid skillType: ${skillType}`);
        }

        return CoSkills_Utils_Common.getPowerSkillTargetRadiusBySkillIds(this.getWar().getGcData(), this.getCoSkills(skillType), targetIndex);
    }
    public getPowerSkillTargetRange(skillType: CoSkills_Constants.SkillTypeId, targetIndex: number): CoSkills_Types.PowerSkillTargetRange | null {
        if ((skillType !== CoSkills_Constants.SkillTypeId.Power) &&
            (skillType !== CoSkills_Constants.SkillTypeId.SuperPower)
        ) {
            throw Helpers_Misc.newError(`Invalid skillType: ${skillType}`);
        }

        return CoSkills_Utils_Common.getPowerSkillTargetRangeBySkillIds(this.getWar().getGcData(), this.getCoSkills(skillType), targetIndex);
    }
    public checkCoIsUsingActiveSkill(): boolean {
        const t = this.getCoUsingSkillType();
        return (t === CoSkills_Constants.SkillTypeId.Power) || (t === CoSkills_Constants.SkillTypeId.SuperPower);
    }
    public checkHasZoneSkillForCurrentSkills(): boolean {
        const currentSkills = this.getCoCurrentSkills();
        if ((!currentSkills) || (!currentSkills.length)) {
            return true;
        } else {
            const gameConfig = this.getWar().getGcData();
            for (const skillId of currentSkills) {
                if (gameConfig.getCoSkillCfg(skillId)?.getShowZone()) {
                    return true;
                }
            }
            return false;
        }
    }
    public checkCanUseCoSkill(skillType: CoSkills_Constants.SkillTypeId): boolean {
        if ((skillType !== CoSkills_Constants.SkillTypeId.Power)        &&
            (skillType !== CoSkills_Constants.SkillTypeId.SuperPower)
        ) {
            return false;
        }

        const war = this.getWar();
        if ((this.getCoEnergyType() !== Cos_Constants.EnergyTypeId.Trilogy)                                ||
            (this.getMaxSinglePowerSkillTargetsCount(skillType) > war.getTileMap().getMapSize().getGridsCount())
        ) {
            return false;
        }

        if ((this.checkCoIsUsingActiveSkill())  ||
            (!this.getCoSkills(skillType).length)
        ) {
            return false;
        }

        {
            const playerIndex       = this.getPlayerIndex();
            const canActivateByOpa  = war.getWarEventManager().checkOpaCanActivateCoSkill(playerIndex);
            if (canActivateByOpa === false) {
                return false;
            } else if (canActivateByOpa == null) {
                if (!war.getCommonSettingManager().getPlayerRule(playerIndex).getCanActivateCoSkill()) {
                    return false;
                }
            }
        }

        const energy = this.getCoCurrentEnergy();
        if (skillType === CoSkills_Constants.SkillTypeId.Power) {
            const powerEnergy = this.getCoPowerEnergy();
            return (powerEnergy != null) && (energy >= powerEnergy);

        } else if (skillType === CoSkills_Constants.SkillTypeId.SuperPower) {
            const superPowerEnergy = this.getCoSuperPowerEnergy();
            return (superPowerEnergy != null) && (energy >= superPowerEnergy);

        } else {
            return false;
        }
    }
    public checkCanGetEnergyWithBattle(): boolean {
        return (!!this.getCoBasicCfg().getCanGetEnergyWithBattleOnPowerSkills())
            || (!this.checkCoIsUsingActiveSkill());
    }

    public updateOnUseCoSkill(skillType: CoSkills_Constants.SkillTypeId, needUpdateView: boolean): void {
        if (skillType === CoSkills_Constants.SkillTypeId.Power) {
            this.addAndValidateCoCurrentEnergy(-Helpers_Misc.getExisted(this.getCoPowerEnergy()), needUpdateView);

        } else if (skillType === CoSkills_Constants.SkillTypeId.SuperPower) {
            this.addAndValidateCoCurrentEnergy(-Helpers_Misc.getExisted(this.getCoSuperPowerEnergy()), needUpdateView);

        } else {
            throw Helpers_Misc.newError(`Invalid skillType: ${skillType}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_UpdateOnUseCoSkill_02);
        }

        this._setCoPowerActivatedCount(this.getCoPowerActivatedCount() + 1);
        this.setCoUsingSkillType(skillType, needUpdateView);
    }

    public getCoIsDestroyedInTurn(): boolean {
        return Helpers_Misc.getExisted(this._coIsDestroyedInTurn);
    }
    public setCoIsDestroyedInTurn(isDestroyed: boolean): void {
        this._coIsDestroyedInTurn = isDestroyed;
    }

    public getCoMaxBoardCountOffset(): number {
        return this._coMaxBoardCountOffset;
    }
    public setCoMaxBoardCountOffset(offset: number): void {
        if (!Players_Utils_Common.checkIsValidCoMaxBoardCountOffset(offset)) {
            throw Helpers_Misc.newError(`Invalid coMaxBoardCountOffset: ${offset}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_12);
        }

        this._coMaxBoardCountOffset = offset;
    }
    public setAndValidateCoMaxBoardCountOffset(offset: number): void {
        this.setCoMaxBoardCountOffset(Players_Utils_Common.getValidCoMaxBoardCountOffset(offset));
    }
    public addCoMaxBoardCountOffset(delta: number): void {
        this.setAndValidateCoMaxBoardCountOffset(this.getCoMaxBoardCountOffset() + delta);
    }

    public getCoMaxBoardCount(): number {
        if (this.getCoEnergyType() === Cos_Constants.EnergyTypeId.Trilogy) {
            return 0;
        }

        return Numbers_Utils.getValueInRange({
            minValue : 0,
            maxValue : Numbers_Constants.MaxInt32,
            rawValue : this.getCoBasicCfg().getMaxBoardCount() + this.getCoMaxBoardCountOffset(),
        });
    }

    public getCoBoardCostPercentageOffset(): number {
        return this._coBoardCostPercentageOffset;
    }
    public setCoBoardCostPercentageOffset(offset: number): void {
        if (!Players_Utils_Common.checkIsValidCoBoardCostPercentageOffset(offset)) {
            throw Helpers_Misc.newError(`Invalid coBoardCostPercentageOffset: ${offset}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_13);
        }

        this._coBoardCostPercentageOffset = offset;
    }
    public setAndValidateCoBoardCostPercentageOffset(offset: number): void {
        this.setCoBoardCostPercentageOffset(Players_Utils_Common.getValidCoBoardCostPercentageOffset(offset));
    }
    public addCoBoardCostPercentageOffset(delta: number): void {
        this.setAndValidateCoBoardCostPercentageOffset(this.getCoBoardCostPercentageOffset() + delta);
    }

    public getCoBoardCostPercentage(): number {
        return Numbers_Utils.getValueInInt32(this.getCoBasicCfg().getBoardCostPercentage() + this.getCoBoardCostPercentageOffset());
    }

    public getCopOverridingBaseEnergy(): number | null {
        return this._copOverridingBaseEnergy;
    }
    public setCopOverridingBaseEnergy(energy: number | null, needUpdateView: boolean): void {
        const normalizedEnergy = energy ?? null;
        if (!Players_Utils_Common.checkIsValidCopOverridingBaseEnergy(normalizedEnergy)) {
            throw Helpers_Misc.newError(`Invalid copOverridingBaseEnergy: ${energy}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_14);
        }

        if (this.getCopOverridingBaseEnergy() !== normalizedEnergy) {
            this._copOverridingBaseEnergy = normalizedEnergy;

            if ((needUpdateView) && (this.getWar2()?.getView())) {
                Notifications_Dispatcher.dispatch("BwCoEnergyChanged");
            }
        }
    }
    public setAndValidateCopOverridingBaseEnergy(energy: number | null, needUpdateView: boolean): void {
        this.setCopOverridingBaseEnergy(Players_Utils_Common.getValidCopOverridingBaseEnergy(energy), needUpdateView);
    }

    public getScopOverridingBaseEnergy(): number | null {
        return this._scopOverridingBaseEnergy;
    }
    public setScopOverridingBaseEnergy(energy: number | null, needUpdateView: boolean): void {
        const normalizedEnergy = energy ?? null;
        if (!Players_Utils_Common.checkIsValidScopOverridingBaseEnergy(normalizedEnergy)) {
            throw Helpers_Misc.newError(`Invalid scopOverridingBaseEnergy: ${energy}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_15);
        }

        if (this.getScopOverridingBaseEnergy() !== normalizedEnergy) {
            this._scopOverridingBaseEnergy = normalizedEnergy;

            if ((needUpdateView) && (this.getWar2()?.getView())) {
                Notifications_Dispatcher.dispatch("BwCoEnergyChanged");
            }
        }
    }
    public setAndValidateScopOverridingBaseEnergy(energy: number | null, needUpdateView: boolean): void {
        this.setScopOverridingBaseEnergy(Players_Utils_Common.getValidScopOverridingBaseEnergy(energy), needUpdateView);
    }

    public getCoZoneRadiusOffset(): number {
        return this._coZoneRadiusOffset;
    }
    public setCoZoneRadiusOffset(offset: number): void {
        if (!Players_Utils_Common.checkIsValidCoZoneRadiusOffset(offset)) {
            throw Helpers_Misc.newError(`Invalid coZoneRadiusOffset: ${offset}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_16);
        }

        this._coZoneRadiusOffset = offset;
    }
    public setAndValidateCoZoneRadiusOffset(offset: number): void {
        this.setCoZoneRadiusOffset(Players_Utils_Common.getValidCoZoneRadiusOffset(offset));
    }
    public addCoZoneRadiusOffset(delta: number): void {
        this.setAndValidateCoZoneRadiusOffset(this.getCoZoneRadiusOffset() + delta);
    }

    public getAdditionalPassiveSkillIdList(): number[] {
        return this._additionalPassiveSkillIdList.concat();
    }
    public setAdditionalPassiveSkillIdList(skillIdList: readonly number[], gcData?: GameConfigs_GameConfig.GameConfig): void {
        const resolvedGcData = gcData ?? this.getWar().getGcData();
        if (!Players_Utils_Common.checkIsValidAdditionalCoSkillIdList(skillIdList, resolvedGcData)) {
            throw Helpers_Misc.newError(`Invalid additionalPassiveSkillIdList: ${skillIdList}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_17);
        }

        this._additionalPassiveSkillIdList.length = 0;
        this._additionalPassiveSkillIdList.push(...skillIdList);
    }
    public setAndValidateAdditionalPassiveSkillIdList(skillIdList: readonly number[], gcData?: GameConfigs_GameConfig.GameConfig): void {
        const resolvedGcData = gcData ?? this.getWar().getGcData();
        this.setAdditionalPassiveSkillIdList(Players_Utils_Common.getValidAdditionalCoSkillIdList(skillIdList, resolvedGcData), resolvedGcData);
    }

    public getAdditionalCopSkillIdList(): number[] {
        return this._additionalCopSkillIdList.concat();
    }
    public setAdditionalCopSkillIdList(skillIdList: readonly number[], needUpdateView: boolean, gcData?: GameConfigs_GameConfig.GameConfig): void {
        const resolvedGcData = gcData ?? this.getWar().getGcData();
        if (!Players_Utils_Common.checkIsValidAdditionalCoSkillIdList(skillIdList, resolvedGcData)) {
            throw Helpers_Misc.newError(`Invalid additionalCopSkillIdList: ${skillIdList}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_18);
        }

        if (!Helpers_Collection.checkIsSameList(this._additionalCopSkillIdList, skillIdList)) {
            this._additionalCopSkillIdList.length = 0;
            this._additionalCopSkillIdList.push(...skillIdList);

            if ((needUpdateView) && (this.getWar2()?.getView())) {
                Notifications_Dispatcher.dispatch("BwCoEnergyChanged");
            }
        }
    }
    public setAndValidateAdditionalCopSkillIdList(skillIdList: readonly number[], needUpdateView: boolean, gcData?: GameConfigs_GameConfig.GameConfig): void {
        const resolvedGcData = gcData ?? this.getWar().getGcData();
        this.setAdditionalCopSkillIdList(Players_Utils_Common.getValidAdditionalCoSkillIdList(skillIdList, resolvedGcData), needUpdateView, resolvedGcData);
    }

    public getAdditionalScopSkillIdList(): number[] {
        return this._additionalScopSkillIdList.concat();
    }
    public setAdditionalScopSkillIdList(skillIdList: readonly number[], needUpdateView: boolean, gcData?: GameConfigs_GameConfig.GameConfig): void {
        const resolvedGcData = gcData ?? this.getWar().getGcData();
        if (!Players_Utils_Common.checkIsValidAdditionalCoSkillIdList(skillIdList, resolvedGcData)) {
            throw Helpers_Misc.newError(`Invalid additionalScopSkillIdList: ${skillIdList}`, Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_19);
        }

        if (!Helpers_Collection.checkIsSameList(this._additionalScopSkillIdList, skillIdList)) {
            this._additionalScopSkillIdList.length = 0;
            this._additionalScopSkillIdList.push(...skillIdList);

            if ((needUpdateView) && (this.getWar2()?.getView())) {
                Notifications_Dispatcher.dispatch("BwCoEnergyChanged");
            }
        }
    }
    public setAndValidateAdditionalScopSkillIdList(skillIdList: readonly number[], needUpdateView: boolean, gcData?: GameConfigs_GameConfig.GameConfig): void {
        const resolvedGcData = gcData ?? this.getWar().getGcData();
        this.setAdditionalScopSkillIdList(Players_Utils_Common.getValidAdditionalCoSkillIdList(skillIdList, resolvedGcData), needUpdateView, resolvedGcData);
    }

    public getUnitCostModifier(unitTypeId: number): number {
        const currentSkills = this.getCoCurrentSkills();
        if (!currentSkills.length) {
            return 1;
        }

        // const getCoGridIndexArrayOnMap  = Helpers.createLazyFunc(() => this.getCoGridIndexListOnMap());
        const gameConfig                = this.getWar().getGcData();
        let modifier                    = 1;
        for (const skillId of currentSkills) {
            modifier *= CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Cost.getTotalMultiplier({
                gameConfig : gameConfig,
                cfg        : gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfUnitPermanentAttributes(),
                unitTypeId : unitTypeId,
            });
        }

        return modifier;
    }
    public getUnitCostOffset(unitTypeId: number): number {
        const currentSkills = this.getCoCurrentSkills();
        if (!currentSkills.length) {
            return 0;
        }

        const gameConfig    = this.getWar().getGcData();
        let offset          = 0;
        for (const skillId of currentSkills) {
            offset += CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Cost.getTotalOffset({
                gameConfig : gameConfig,
                cfg        : gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfUnitPermanentAttributes(),
                unitTypeId : unitTypeId,
            });
        }

        return offset;
    }
    public getCoEnergyGrowthPercentageOffsetByCo(): number {
        const currentSkills = this.getCoCurrentSkills();
        if (!currentSkills.length) {
            return 0;
        }

        const gameConfig    = this.getWar().getGcData();
        let offset          = 0;
        for (const skillId of currentSkills) {
            offset += CoSkills_Utils_Persistent_SelfCoEnergy.getTotalGrowthPercentageOffset(
                gameConfig.getCoSkillCfg(skillId)?.getPersistent()?.getSelfCoEnergy(),
            );
        }

        return offset;
    }

    public getCoBasicCfg(): CoBasicCfg {
        return Helpers_Misc.getExisted(this.getWar().getGcData().getCoBasicCfg(this.getCoId()));
    }

    public getOwnedTalentArray(): OwnedTalentData[] {
        return this._ownedTalentArray.map(v => v.clone());
    }
    public setOwnedTalentArray(talentArray: readonly OwnedTalentData[], needUpdateView: boolean): void {
        this._ownedTalentArray.length = 0;
        for (const item of talentArray) {
            if ((item.getTalentId() > 0) && (item.getCount() > 0)) {
                this._ownedTalentArray.push(item.clone());
            }
        }
        if ((needUpdateView) && (this.getWar2()?.getView())) {
            Notifications_Dispatcher.dispatch("BwPlayerTalentDrawChanged", { player : this });
        }
    }

    public getPendingTalentDrawTicketArray(): TalentDrawTicket[] {
        return this._pendingTalentDrawTicketArray.map(v => v.clone());
    }
    public setPendingTalentDrawTicketArray(ticketArray: readonly TalentDrawTicket[], needUpdateView: boolean): void {
        this._pendingTalentDrawTicketArray.length = 0;
        for (const ticket of ticketArray) {
            if (this._pendingTalentDrawTicketArray.length >= Players_Constants.TalentDraw.MaxPendingTicketsCount) {
                break;
            }
            this._pendingTalentDrawTicketArray.push(ticket.clone());
        }
        if ((needUpdateView) && (this.getWar2()?.getView())) {
            Notifications_Dispatcher.dispatch("BwPlayerTalentDrawChanged", { player : this });
        }
    }
    public enqueueTalentDrawTickets(choiceCount: number, rarityWeightMultipliers: readonly number[], drawCount: number, unusedScore: number, needUpdateView: boolean): void {
        for (let i = 0; i < drawCount; ++i) {
            if (this._pendingTalentDrawTicketArray.length >= Players_Constants.TalentDraw.MaxPendingTicketsCount) {
                break;
            }
            this._pendingTalentDrawTicketArray.push(TalentDrawTicket.fromJson({
                choiceCount,
                rarityWeightMultipliers : rarityWeightMultipliers.concat(),
                unusedScore,
            }));
        }
        if ((needUpdateView) && (this.getWar2()?.getView())) {
            Notifications_Dispatcher.dispatch("BwPlayerTalentDrawChanged", { player : this });
        }
    }
    public dequeuePendingTalentDrawTicket(needUpdateView: boolean): TalentDrawTicket | null {
        const ticket = this._pendingTalentDrawTicketArray.shift() ?? null;
        if ((ticket != null) && (needUpdateView) && (this.getWar2()?.getView())) {
            Notifications_Dispatcher.dispatch("BwPlayerTalentDrawChanged", { player : this });
        }
        return ticket;
    }

    public getActiveTalentDraw(): ActiveTalentDraw | null {
        return this._activeTalentDraw?.clone() ?? null;
    }
    public setActiveTalentDraw(activeTalentDraw: ActiveTalentDraw | null | undefined, needUpdateView: boolean): void {
        this._activeTalentDraw = ((activeTalentDraw != null) && (activeTalentDraw.getOfferArray().length > 0))
            ? activeTalentDraw.clone()
            : null;
        if ((needUpdateView) && (this.getWar2()?.getView())) {
            Notifications_Dispatcher.dispatch("BwPlayerTalentDrawChanged", { player : this });
        }
    }

    public getSkippedTalentDrawScore(): number {
        return this._skippedTalentDrawScore;
    }
    public setSkippedTalentDrawScore(score: number, needUpdateView: boolean): void {
        this._skippedTalentDrawScore = score;
        if ((needUpdateView) && (this.getWar2()?.getView())) {
            Notifications_Dispatcher.dispatch("BwPlayerTalentDrawChanged", { player : this });
        }
    }
    public addSkippedTalentDrawScore(delta: number, needUpdateView: boolean): void {
        if (delta <= 0) {
            return;
        }
        this.setSkippedTalentDrawScore(
            Numbers_Utils.getValueInRange({
                minValue : 0,
                maxValue : Numbers_Constants.MaxInt32,
                rawValue : Math.max(0, this._skippedTalentDrawScore) + delta,
            }),
            needUpdateView,
        );
    }

    public applyPlayerAttributeBonus(
        bonus          : PlayerAttributeBonus | null | undefined,
        gcData         : GameConfigs_GameConfig.GameConfig,
        needUpdateView : boolean,
    ): void {
        this.setAndValidateCoMaxBoardCountOffset(bonus?.getCoMaxBoardCountOffset() ?? 0);
        this.setAndValidateCoBoardCostPercentageOffset(bonus?.getCoBoardCostPercentageOffset() ?? 0);
        this.setAndValidateCopOverridingBaseEnergy(bonus?.getCopOverridingBaseEnergy() ?? null, needUpdateView);
        this.setAndValidateScopOverridingBaseEnergy(bonus?.getScopOverridingBaseEnergy() ?? null, needUpdateView);
        this.setAndValidateCoZoneRadiusOffset(bonus?.getCoZoneRadiusOffset() ?? 0);
        this.setAndValidateAdditionalPassiveSkillIdList(bonus?.getAdditionalPassiveSkillIdList() ?? [], gcData);
        this.setAndValidateAdditionalCopSkillIdList(bonus?.getAdditionalCopSkillIdList() ?? [], needUpdateView, gcData);
        this.setAndValidateAdditionalScopSkillIdList(bonus?.getAdditionalScopSkillIdList() ?? [], needUpdateView, gcData);
    }

    public setOwnedTalentArrayAndRecalculateBonus(
        talentArray    : readonly OwnedTalentData[],
        gcData         : GameConfigs_GameConfig.GameConfig,
        needUpdateView : boolean,
    ): void {
        this.setOwnedTalentArray(talentArray, false);

        const bonus = RogueLike_Utils.buildPlayerAttributeBonusFromTalents(gcData, this._ownedTalentArray);
        this.applyPlayerAttributeBonus(bonus, gcData, needUpdateView);

        if ((needUpdateView) && (this.getWar2()?.getView())) {
            const war         = this.getWar();
            const playerIndex = this.getPlayerIndex();
            for (const unit of war.getUnitMap().getAllUnitsOnMap()) {
                if (unit.getPlayerIndex() === playerIndex) {
                    unit.flushDataToView();
                }
            }
            war.getTileMap().getView()?.updateCoZone();
            Notifications_Dispatcher.dispatch("BwCoEnergyChanged");
            Notifications_Dispatcher.dispatch("BwPlayerTalentDrawChanged", { player : this });
        }
    }

    public addOwnedTalentAndApplyBonus(talentId: number, gcData: GameConfigs_GameConfig.GameConfig, needUpdateView: boolean): void {
        const cfg = Helpers_Misc.getExisted(gcData.getRogueLikeTalentCfg(talentId), Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_TalentDraw_00);

        let updated = false;
        for (const owned of this._ownedTalentArray) {
            if (owned.getTalentId() === talentId) {
                owned.setCount(owned.getCount() + 1);
                updated = true;
                break;
            }
        }
        if (!updated) {
            this._ownedTalentArray.push(
                this._createOwnedTalentData(talentId, 1),
            );
        }

        if (cfg.getCoMaxBoardCountOffset() !== 0) {
            this.addCoMaxBoardCountOffset(cfg.getCoMaxBoardCountOffset());
        }
        if (cfg.getCoBoardCostPercentageOffset() !== 0) {
            this.addCoBoardCostPercentageOffset(cfg.getCoBoardCostPercentageOffset());
        }
        if (cfg.getCoZoneRadiusOffset() !== 0) {
            this.addCoZoneRadiusOffset(cfg.getCoZoneRadiusOffset());
        }

        const copVal = cfg.getCopOverridingBaseEnergy();
        if (copVal != null) {
            const curCop = this.getCopOverridingBaseEnergy();
            this.setAndValidateCopOverridingBaseEnergy(curCop != null ? Math.min(curCop, copVal) : copVal, needUpdateView);
        }

        const scopVal = cfg.getScopOverridingBaseEnergy();
        if (scopVal != null) {
            const curScop = this.getScopOverridingBaseEnergy();
            this.setAndValidateScopOverridingBaseEnergy(curScop != null ? Math.min(curScop, scopVal) : scopVal, needUpdateView);
        }

        const addPassive = cfg.getAdditionalPassiveSkillIdList();
        if (addPassive.length > 0) {
            const merged = this.getAdditionalPassiveSkillIdList();
            merged.push(...addPassive);
            this.setAndValidateAdditionalPassiveSkillIdList(merged, gcData);
        }

        const addCop = cfg.getAdditionalCopSkillIdList();
        if (addCop.length > 0) {
            const merged = this.getAdditionalCopSkillIdList();
            merged.push(...addCop);
            this.setAndValidateAdditionalCopSkillIdList(merged, needUpdateView, gcData);
        }

        const addScop = cfg.getAdditionalScopSkillIdList();
        if (addScop.length > 0) {
            const merged = this.getAdditionalScopSkillIdList();
            merged.push(...addScop);
            this.setAndValidateAdditionalScopSkillIdList(merged, needUpdateView, gcData);
        }

        if ((needUpdateView) && (this.getWar2()?.getView())) {
            const playerIndex = this.getPlayerIndex();
            for (const unit of this.getWar().getUnitMap().getAllUnitsOnMap()) {
                if (unit.getPlayerIndex() === playerIndex) {
                    unit.flushDataToView();
                }
            }
            Notifications_Dispatcher.dispatch("BwCoEnergyChanged");
            Notifications_Dispatcher.dispatch("BwPlayerTalentDrawChanged", { player : this });
        }
    }

    private _createOwnedTalentData(talentId: number, count: number): OwnedTalentData {
        return OwnedTalentData.fromJson({ talentId, count });
    }
}
