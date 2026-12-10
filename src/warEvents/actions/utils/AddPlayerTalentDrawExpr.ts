import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    ExpressionParsers_Contexts_Player,
    ExpressionParsers_Parser,
    ExpressionParsers_Results_Num,
    ExpressionParsers_Results_NumArray,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Numbers_Utils,
    Players_Constants,
    WarEvents_Actions_Constants_AddPlayerTalentDrawExpr,
    type AuxiliaryTypes_AuxiliaryTypes,
    type BaseWar_Model_War,
    type Players_Player,
} from "../../../internal.ts";
import type { WeaAddPlayerTalentDrawExpr } from "../../../proto/schema/CommonProto/WarEvent/WeaAddPlayerTalentDrawExpr.ts";

export function checkIsValid(
    action               : AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaAddPlayerTalentDrawExpr>,
    customCounterNameSet : Set<string>,
): boolean {
    if (action == null) {
        return false;
    }

    if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
        str                  : action.getConPlayerFilter(),
        expressionInfo       : WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ConPlayerFilter,
        customCounterNameSet : customCounterNameSet,
    })) {
        return false;
    }

    if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
        str                  : action.getActChoiceCount(),
        expressionInfo       : WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActChoiceCount,
        customCounterNameSet : customCounterNameSet,
    })) {
        return false;
    }

    if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
        str                  : action.getActDrawCount(),
        expressionInfo       : WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActDrawCount,
        customCounterNameSet : customCounterNameSet,
    })) {
        return false;
    }

    if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
        str                  : action.getActRarityWeightMultipliers(),
        expressionInfo       : WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActRarityWeightMultipliers,
        customCounterNameSet : customCounterNameSet,
    })) {
        return false;
    }

    if (!ExpressionParsers_Parser.Parser.checkIsValidString2({
        str                  : action.getActUnusedDrawScore(),
        expressionInfo       : WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActUnusedDrawScore,
        customCounterNameSet : customCounterNameSet,
    })) {
        return false;
    }

    return true;
}

export function getBriefDesc(data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaAddPlayerTalentDrawExpr>): string | null {
    if (data == null) {
        return null;
    }

    return Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatPlayerTalentDrawExprBrief, data.getConPlayerFilter() ?? Lang_Constants.UndefinedError);
}

export function getDetailDesc(data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaAddPlayerTalentDrawExpr>): string | null {
    if (data == null) {
        return null;
    }

    const additionalText = [
        data.getActChoiceCount()             ? `${WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActChoiceCount.getTitleText()}: ${data.getActChoiceCount()}`                         : null,
        data.getActDrawCount()               ? `${WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActDrawCount.getTitleText()}: ${data.getActDrawCount()}`                             : null,
        data.getActRarityWeightMultipliers() ? `${WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActRarityWeightMultipliers.getTitleText()}: ${data.getActRarityWeightMultipliers()}` : null,
        data.getActUnusedDrawScore()         ? `${WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActUnusedDrawScore.getTitleText()}: ${data.getActUnusedDrawScore()}`                 : null,
    ].filter(v => v != null).join(`\n`);

    const briefDesc = Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatPlayerTalentDrawExprBrief, data.getConPlayerFilter() ?? Lang_Constants.UndefinedError);
    return additionalText ? `${briefDesc}\n${additionalText}` : briefDesc;
}

export function getErrorTip(data: WeaAddPlayerTalentDrawExpr, customCounterNameSet: Set<string>): string | null {
    const infoList: { str: AuxiliaryTypes_AuxiliaryTypes.Undefinable<string>; info: typeof WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict[keyof typeof WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict] }[] = [
        { str : data.getConPlayerFilter(),            info : WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ConPlayerFilter },
        { str : data.getActChoiceCount(),             info : WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActChoiceCount },
        { str : data.getActDrawCount(),               info : WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActDrawCount },
        { str : data.getActRarityWeightMultipliers(), info : WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActRarityWeightMultipliers },
        { str : data.getActUnusedDrawScore(),         info : WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActUnusedDrawScore },
    ];

    for (const { str, info } of infoList) {
        const errorData = ExpressionParsers_Parser.Parser.getErrorDataForString2({
            str                  : str,
            expressionInfo       : info,
            customCounterNameSet : customCounterNameSet,
        });
        if (errorData.errorCode) {
            return `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, info.getTitleText())} ${errorData.errorText}`;
        }
    }

    return null;
}

function checkIsMeetConditionForPlayer(action: WeaAddPlayerTalentDrawExpr, player: Players_Player.Player): boolean {
    try {
        const result = ExpressionParsers_Parser.Parser.getParseResult(action.getConPlayerFilter() ?? ``).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        return (result instanceof ExpressionParsers_Results_Num.Num) && (result.num !== 0);
    } catch {
        return false;
    }
}

function evalActChoiceCount(action: WeaAddPlayerTalentDrawExpr, player: Players_Player.Player): number | null {
    const act = action.getActChoiceCount();
    if (!act) {
        return Players_Constants.TalentDraw.DefaultChoiceCount;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (!(epResult instanceof ExpressionParsers_Results_Num.Num) || (!Number.isFinite(epResult.num))) {
            return null;
        }

        return Numbers_Utils.getValueInRange({
            minValue : Players_Constants.TalentDraw.MinChoiceCount,
            maxValue : Players_Constants.TalentDraw.MaxChoiceCount,
            rawValue : Math.floor(epResult.num),
        });
    } catch {
        return null;
    }
}

function evalActDrawCount(action: WeaAddPlayerTalentDrawExpr, player: Players_Player.Player): number | null {
    const act = action.getActDrawCount();
    if (!act) {
        return Players_Constants.TalentDraw.DefaultDrawCount;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (!(epResult instanceof ExpressionParsers_Results_Num.Num) || (!Number.isFinite(epResult.num))) {
            return null;
        }

        const drawCount = Numbers_Utils.getValueInInt32(epResult.num);
        if (drawCount <= 0) {
            return 0;
        }

        return Math.min(drawCount, Players_Constants.TalentDraw.MaxDrawCount);
    } catch {
        return null;
    }
}

function evalActRarityWeightMultipliers(action: WeaAddPlayerTalentDrawExpr, player: Players_Player.Player): readonly number[] | null {
    const act = action.getActRarityWeightMultipliers();
    if (!act) {
        return Players_Constants.DefaultTalentDrawRarityWeightMultipliers;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (!(epResult instanceof ExpressionParsers_Results_NumArray.NumArray)) {
            return null;
        }

        const rawArray = epResult.numberArray;
        if (rawArray.length !== Players_Constants.TalentDraw.RarityCount) {
            return null;
        }

        const weights: number[] = [];
        let weightSum = 0;
        for (const raw of rawArray) {
            if (!Number.isFinite(raw)) {
                return null;
            }

            const w = Numbers_Utils.getValueInInt32(raw);
            if (w < 0) {
                return null;
            }

            weights.push(w);
            weightSum += w;
        }

        return weightSum > 0 ? weights : null;
    } catch {
        return null;
    }
}

function evalActUnusedDrawScore(action: WeaAddPlayerTalentDrawExpr, player: Players_Player.Player): number | null {
    const act = action.getActUnusedDrawScore();
    if (!act) {
        return Players_Constants.TalentDraw.DefaultUnusedDrawScore;
    }

    try {
        const epResult = ExpressionParsers_Parser.Parser.getParseResult(act).eval(new ExpressionParsers_Contexts_Player.Player(player), false);
        if (!(epResult instanceof ExpressionParsers_Results_Num.Num) || (!Number.isFinite(epResult.num))) {
            return null;
        }

        return Numbers_Utils.getValueInRange({
            minValue : Players_Constants.TalentDraw.MinUnusedDrawScore,
            maxValue : Players_Constants.TalentDraw.MaxUnusedDrawScore,
            rawValue : Math.floor(epResult.num),
        });
    } catch {
        return null;
    }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function executeAsOuterWar(_action: WeaAddPlayerTalentDrawExpr): Promise<void> {
    // Player ticket changes are synced via CommonExtraData.playerArrayAfterAction
}

export async function executeAsLocalWar(
    action        : WeaAddPlayerTalentDrawExpr,
    war           : BaseWar_Model_War.War,
    isFastExecute : boolean,
): Promise<AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation> {
    const grants: {
        player          : Players_Player.Player;
        choiceCount     : number;
        weights         : readonly number[];
        drawCount       : number;
        unusedDrawScore : number;
    }[] = [];

    for (const player of war.getPlayerManager().getAllPlayers(true)) {
        if (!checkIsMeetConditionForPlayer(action, player)) {
            continue;
        }

        const choiceCount = evalActChoiceCount(action, player);
        if (choiceCount == null) {
            continue;
        }

        const drawCount = evalActDrawCount(action, player);
        if ((drawCount == null) || (drawCount <= 0)) {
            continue;
        }

        const weights = evalActRarityWeightMultipliers(action, player);
        if (weights == null) {
            continue;
        }

        const unusedDrawScore = evalActUnusedDrawScore(action, player);
        if (unusedDrawScore == null) {
            continue;
        }

        grants.push({
            player,
            choiceCount,
            weights,
            drawCount,
            unusedDrawScore,
        });
    }

    const changedThings = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
    for (const { player, choiceCount, weights, drawCount, unusedDrawScore } of grants) {
        player.enqueueTalentDrawTickets(choiceCount, weights, drawCount, unusedDrawScore, !isFastExecute);
        changedThings.addPlayer(player);
    }

    return changedThings;
}
