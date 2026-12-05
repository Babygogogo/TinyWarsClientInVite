import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    Players_Utils_Common,
    CoSkills_Utils_Common,
    WarEvents_Actions_Constants_SetPlayerStateExpr,
    Players_Constants,
    Lang_Utils,
    Cos_Utils,
    Numbers_Utils,
    ExpressionParsers_Results_Num,
    ExpressionParsers_Parser,
    ExpressionParsers_Contexts_Player,
    AuxiliaryTypes_PlayerDataForWeaSetPlayerState,
    Lang_Constants, Lang_TextType,
    type BaseWar_Model_War,
    type Players_Player,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../../internal.ts";
import type { WeaSetPlayerStateExpr } from "../../../proto/schema/CommonProto/WarEvent/WeaSetPlayerStateExpr.ts";

export function checkIsValid(action: AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaSetPlayerStateExpr>, customCounterNameSet: Set<string>): boolean {
    if (action == null) {
        return false;
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getConPlayerFilter(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ConPlayerFilter,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getActAliveState(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActAliveState,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getActCoId(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoId,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getActCoEnergy(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoEnergy,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getActCoMaxBoardCountOffset(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoMaxBoardCountOffset,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getActCoBoardCostPercentageOffset(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoBoardCostPercentageOffset,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getActCopOverridingBaseEnergy(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCopOverridingBaseEnergy,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getActScopOverridingBaseEnergy(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActScopOverridingBaseEnergy,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getActCoZoneRadiusOffset(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoZoneRadiusOffset,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getActFund(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActFund,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getActIsSkipTurn(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActSkipTurn,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getActCoUsingSkillType(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoUsingSkillType,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    {
        if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
            str                  : action.getActActivateCoSkillType(),
            expressionInfo       : WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActActivateCoSkillType,
            customCounterNameSet : customCounterNameSet,
        })) {
            return false;
        }
    }

    return true;
}

export function getBriefDesc(data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaSetPlayerStateExpr>): string | null {
    if (data == null) {
        return null;
    }

    return Lang_Utils.getFormattedText(Lang_TextType.TextType.F0045, data.getConPlayerFilter() ?? Lang_Constants.UndefinedError);
}
export function getDetailDesc(data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaSetPlayerStateExpr>): string | null {
    if (data == null) {
        return null;
    }

    const additionalText = [
        data.getActAliveState()                     ? `${WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActAliveState.getTitleText()}: ${data.getActAliveState()}`                                   : null,
        data.getActCoId()                           ? `${WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoId.getTitleText()}: ${data.getActCoId()}`                                               : null,
        data.getActCoEnergy()                       ? `${WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoEnergy.getTitleText()}: ${data.getActCoEnergy()}`                                       : null,
        data.getActCoMaxBoardCountOffset()          ? `${WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoMaxBoardCountOffset.getTitleText()}: ${data.getActCoMaxBoardCountOffset()}`             : null,
        data.getActCoBoardCostPercentageOffset()    ? `${WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoBoardCostPercentageOffset.getTitleText()}: ${data.getActCoBoardCostPercentageOffset()}` : null,
        data.getActCopOverridingBaseEnergy()        ? `${WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCopOverridingBaseEnergy.getTitleText()}: ${data.getActCopOverridingBaseEnergy()}`         : null,
        data.getActScopOverridingBaseEnergy()       ? `${WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActScopOverridingBaseEnergy.getTitleText()}: ${data.getActScopOverridingBaseEnergy()}`       : null,
        data.getActCoZoneRadiusOffset()             ? `${WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoZoneRadiusOffset.getTitleText()}: ${data.getActCoZoneRadiusOffset()}`                   : null,
        data.getActFund()                           ? `${WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActFund.getTitleText()}: ${data.getActFund()}`                                               : null,
        data.getActIsSkipTurn()                     ? `${WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActSkipTurn.getTitleText()}: ${data.getActIsSkipTurn()}`                                     : null,
        data.getActCoUsingSkillType()               ? `${WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoUsingSkillType.getTitleText()}: ${data.getActCoUsingSkillType()}`                       : null,
        data.getActActivateCoSkillType()            ? `${WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActActivateCoSkillType.getTitleText()}: ${data.getActActivateCoSkillType()}`                 : null,
    ].filter(v => v != null).join(`\n`);

    return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0045, data.getConPlayerFilter() ?? Lang_Constants.UndefinedError)}\n${additionalText}`;
}

export function getErrorTip(data: WeaSetPlayerStateExpr, customCounterNameSet: Set<string>): string | null {
    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ConPlayerFilter;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getConPlayerFilter(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActAliveState;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getActAliveState(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoId;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getActCoId(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoEnergy;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getActCoEnergy(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoMaxBoardCountOffset;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getActCoMaxBoardCountOffset(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoBoardCostPercentageOffset;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getActCoBoardCostPercentageOffset(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCopOverridingBaseEnergy;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getActCopOverridingBaseEnergy(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActScopOverridingBaseEnergy;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getActScopOverridingBaseEnergy(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoZoneRadiusOffset;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getActCoZoneRadiusOffset(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActFund;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getActFund(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActSkipTurn;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getActIsSkipTurn(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActCoUsingSkillType;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getActCoUsingSkillType(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    {
        const info      = WarEvents_Actions_Constants_SetPlayerStateExpr.ExpressionInfoDict.ActActivateCoSkillType;
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : data.getActActivateCoSkillType(),
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    return null;
}

function checkIsMeetConditionForPlayer(action: WeaSetPlayerStateExpr, player: Players_Player.Player): boolean {
    try {
        const result = ExpressionParsers_Parser.Parser.getParseResult(action.getConPlayerFilter() ?? ``).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        return (result instanceof ExpressionParsers_Results_Num.Num) && (result.num !== 0);
    } catch {
        return false;
    }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function executeAsOuterWar(_action: WeaSetPlayerStateExpr): Promise<void> {
    // nothing to do
}
export async function executeAsLocalWar(action: WeaSetPlayerStateExpr, war: BaseWar_Model_War.War, isFastExecute: boolean): Promise<AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation> {
    const playerList: Players_Player.Player[] = [];
    for (const player of [...war.getPlayerManager().getAllPlayersDict().values()].sort((v1, v2) => v1.getPlayerIndex() - v2.getPlayerIndex())) {
        if (checkIsMeetConditionForPlayer(action, player)) {
            playerList.push(player);
        }
    }

    const changedThings = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
    for (const newPlayerData of playerList.map(player => generatePlayerDataForWeaSetPlayerState(action, player))) {
        changedThings.mergeFrom(await newPlayerData.apply(war, isFastExecute));
    }

    return changedThings;
}

function generatePlayerDataForWeaSetPlayerState(action: WeaSetPlayerStateExpr, player: Players_Player.Player): AuxiliaryTypes_PlayerDataForWeaSetPlayerState.PlayerDataForWeaSetPlayerState {
    const playerIndex                 = player.getPlayerIndex();
    const fund                        = evalActFundForPlayer(action, player);
    const aliveState                  = evalActAliveStateForPlayer(action, player);
    const coId                        = evalActCoId(action, player);
    const coEnergy                    = evalActCoEnergyForPlayer(action, player);
    const coMaxBoardCountOffset       = evalActCoMaxBoardCountOffsetForPlayer(action, player);
    const coBoardCostPercentageOffset = evalActCoBoardCostPercentageOffsetForPlayer(action, player);
    const copOverridingBaseEnergy     = evalActCopOverridingBaseEnergyForPlayer(action, player);
    const scopOverridingBaseEnergy    = evalActScopOverridingBaseEnergyForPlayer(action, player);
    const coZoneRadiusOffset          = evalActCoZoneRadiusOffsetForPlayer(action, player);
    const isSkipTurn                  = evalActIsSkipTurnForPlayer(action, player);
    const coUsingSkillType            = evalActCoUsingSkillTypeForPlayer(action, player);
    const activateCoSkillType         = evalActActivateCoSkillTypeForPlayer(action, player);

    return new AuxiliaryTypes_PlayerDataForWeaSetPlayerState.PlayerDataForWeaSetPlayerState({
        playerIndex                 : playerIndex,
        fund                        : fund,
        aliveState                  : aliveState,
        coId                        : coId,
        coEnergy                    : coEnergy,
        coMaxBoardCountOffset       : coMaxBoardCountOffset,
        coBoardCostPercentageOffset : coBoardCostPercentageOffset,
        copOverridingBaseEnergy     : copOverridingBaseEnergy,
        scopOverridingBaseEnergy    : scopOverridingBaseEnergy,
        coZoneRadiusOffset          : coZoneRadiusOffset,
        isSkipTurn                  : isSkipTurn,
        coUsingSkillType            : coUsingSkillType,
        activateCoSkillType         : activateCoSkillType,
    });
}

function evalActFundForPlayer(action: WeaSetPlayerStateExpr, player: Players_Player.Player): number | null {
    const act = action.getActFund();
    if (!act) {
        return null;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (epResult instanceof ExpressionParsers_Results_Num.Num) {
            return Numbers_Utils.getValueInRange({
                minValue : Players_Constants.Fund.MinFund,
                maxValue : Players_Constants.Fund.MaxFund,
                rawValue : Math.floor(epResult.num),
            });
        } else {
            return null;
        }
    } catch {
        return null;
    }
}

function evalActAliveStateForPlayer(action: WeaSetPlayerStateExpr, player: Players_Player.Player): number | null {
    const act = action.getActAliveState();
    if (!act) {
        return null;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (epResult instanceof ExpressionParsers_Results_Num.Num) {
            const aliveState = Numbers_Utils.getValueInInt32(epResult.num);
            return Players_Utils_Common.checkIsValidAliveStateId(aliveState) ? aliveState : null;
        } else {
            return null;
        }
    } catch {
        return null;
    }
}

function evalActCoId(action: WeaSetPlayerStateExpr, player: Players_Player.Player): number | null {
    const act = action.getActCoId();
    if (!act) {
        return null;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (epResult instanceof ExpressionParsers_Results_Num.Num) {
            const coId = Numbers_Utils.getValueInInt32(epResult.num);
            return player.getWar().getGcData().getCoBasicCfg(coId) != null ? coId : null;
        } else {
            return null;
        }
    } catch {
        return null;
    }
}

function evalActCoEnergyForPlayer(action: WeaSetPlayerStateExpr, player: Players_Player.Player): number | null {
    const act = action.getActCoEnergy();
    if (!act) {
        return null;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (epResult instanceof ExpressionParsers_Results_Num.Num) {
            return Cos_Utils.getValidEnergy(epResult.num);
        } else {
            return null;
        }
    } catch {
        return null;
    }
}

function evalActCoMaxBoardCountOffsetForPlayer(action: WeaSetPlayerStateExpr, player: Players_Player.Player): number | null {
    const act = action.getActCoMaxBoardCountOffset();
    if (!act) {
        return null;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (epResult instanceof ExpressionParsers_Results_Num.Num) {
            return Players_Utils_Common.getValidCoMaxBoardCountOffset(epResult.num);
        } else {
            return null;
        }
    } catch {
        return null;
    }
}

function evalActCoBoardCostPercentageOffsetForPlayer(action: WeaSetPlayerStateExpr, player: Players_Player.Player): number | null {
    const act = action.getActCoBoardCostPercentageOffset();
    if (!act) {
        return null;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (epResult instanceof ExpressionParsers_Results_Num.Num) {
            return Players_Utils_Common.getValidCoBoardCostPercentageOffset(epResult.num);
        } else {
            return null;
        }
    } catch {
        return null;
    }
}

function evalActOverridingBaseEnergyForPlayer(act: AuxiliaryTypes_AuxiliaryTypes.Undefinable<string>, player: Players_Player.Player, minValue: number, maxValue: number): { value: number | null } | null {
    if (!act) {
        return null;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (!(epResult instanceof ExpressionParsers_Results_Num.Num)) {
            return null;
        }

        const floored = Numbers_Utils.getValueInInt32(epResult.num);
        if (floored < minValue) {
            return { value : null };
        }
        if (floored > maxValue) {
            return { value : maxValue };
        }
        return { value : floored };
    } catch {
        return null;
    }
}

function evalActCopOverridingBaseEnergyForPlayer(action: WeaSetPlayerStateExpr, player: Players_Player.Player): { value: number | null } | null {
    return evalActOverridingBaseEnergyForPlayer(
        action.getActCopOverridingBaseEnergy(),
        player,
        Players_Constants.CopOverridingBaseEnergy.Min,
        Players_Constants.CopOverridingBaseEnergy.Max,
    );
}

function evalActScopOverridingBaseEnergyForPlayer(action: WeaSetPlayerStateExpr, player: Players_Player.Player): { value: number | null } | null {
    return evalActOverridingBaseEnergyForPlayer(
        action.getActScopOverridingBaseEnergy(),
        player,
        Players_Constants.ScopOverridingBaseEnergy.Min,
        Players_Constants.ScopOverridingBaseEnergy.Max,
    );
}

function evalActCoZoneRadiusOffsetForPlayer(action: WeaSetPlayerStateExpr, player: Players_Player.Player): number | null {
    const act = action.getActCoZoneRadiusOffset();
    if (!act) {
        return null;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (epResult instanceof ExpressionParsers_Results_Num.Num) {
            return Players_Utils_Common.getValidCoZoneRadiusOffset(epResult.num);
        } else {
            return null;
        }
    } catch {
        return null;
    }
}

function evalActIsSkipTurnForPlayer(action: WeaSetPlayerStateExpr, player: Players_Player.Player): boolean | null {
    const act = action.getActIsSkipTurn();
    if (!act) {
        return null;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (epResult instanceof ExpressionParsers_Results_Num.Num) {
            return epResult.num !== 0;
        } else {
            return null;
        }
    } catch {
        return null;
    }
}

function evalActCoUsingSkillTypeForPlayer(action: WeaSetPlayerStateExpr, player: Players_Player.Player): number | null {
    const act = action.getActCoUsingSkillType();
    if (!act) {
        return null;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (epResult instanceof ExpressionParsers_Results_Num.Num) {
            const skillType = Numbers_Utils.getValueInInt32(epResult.num);
            return CoSkills_Utils_Common.checkIsValidSkillTypeId(skillType) ? skillType : null;
        } else {
            return null;
        }
    } catch {
        return null;
    }
}

function evalActActivateCoSkillTypeForPlayer(action: WeaSetPlayerStateExpr, player: Players_Player.Player): number | null {
    const act = action.getActActivateCoSkillType();
    if (!act) {
        return null;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (epResult instanceof ExpressionParsers_Results_Num.Num) {
            const skillType = Numbers_Utils.getValueInInt32(epResult.num);
            return CoSkills_Utils_Common.checkIsValidSkillTypeId(skillType) ? skillType : null;
        } else {
            return null;
        }
    } catch {
        return null;
    }
}
