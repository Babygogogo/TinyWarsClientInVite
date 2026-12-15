import {
    ExpressionParsers_Enums,
    Lang_TextType,
    Lang_Utils,
    type ExpressionParsers_Types,
} from "../../../internal.ts";

export const ExpressionInfoDict: {
    ConPlayerFilter             : ExpressionParsers_Types.EpExpressionInfo;
    ActChoiceCount              : ExpressionParsers_Types.EpExpressionInfo;
    ActDrawCount                : ExpressionParsers_Types.EpExpressionInfo;
    ActRarityWeightMultipliers  : ExpressionParsers_Types.EpExpressionInfo;
    ActUnusedDrawScore          : ExpressionParsers_Types.EpExpressionInfo;
} = {
    ConPlayerFilter : {
        contextType  : ExpressionParsers_Enums.ContextType.Player,
        resultTypes  : [ExpressionParsers_Enums.ResultType.Number],
        isRequired   : true,
        getTitleText : () => Lang_Utils.getText(Lang_TextType.TextType.PlayerFilter),
        getHelpText  : () => Lang_Utils.getText(Lang_TextType.TextType.HelpWeaAddPlayerTalentDrawExprConPlayerFilter),
    },
    ActChoiceCount : {
        contextType  : ExpressionParsers_Enums.ContextType.Player,
        resultTypes  : [ExpressionParsers_Enums.ResultType.Number],
        isRequired   : false,
        getTitleText : () => Lang_Utils.getText(Lang_TextType.TextType.ChoiceCount),
        getHelpText  : () => Lang_Utils.getText(Lang_TextType.TextType.HelpWeaAddPlayerTalentDrawExprActChoiceCount),
    },
    ActDrawCount : {
        contextType  : ExpressionParsers_Enums.ContextType.Player,
        resultTypes  : [ExpressionParsers_Enums.ResultType.Number],
        isRequired   : false,
        getTitleText : () => Lang_Utils.getText(Lang_TextType.TextType.DrawCount),
        getHelpText  : () => Lang_Utils.getText(Lang_TextType.TextType.HelpWeaAddPlayerTalentDrawExprActDrawCount),
    },
    ActRarityWeightMultipliers : {
        contextType  : ExpressionParsers_Enums.ContextType.Player,
        resultTypes  : [ExpressionParsers_Enums.ResultType.NumberArray],
        isRequired   : false,
        getTitleText : () => Lang_Utils.getText(Lang_TextType.TextType.RarityWeightMultipliers),
        getHelpText  : () => Lang_Utils.getText(Lang_TextType.TextType.HelpWeaAddPlayerTalentDrawExprActRarityWeightMultipliers),
    },
    ActUnusedDrawScore : {
        contextType  : ExpressionParsers_Enums.ContextType.Player,
        resultTypes  : [ExpressionParsers_Enums.ResultType.Number],
        isRequired   : false,
        getTitleText : () => Lang_Utils.getText(Lang_TextType.TextType.UnusedDrawScore),
        getHelpText  : () => Lang_Utils.getText(Lang_TextType.TextType.HelpWeaAddPlayerTalentDrawExprActUnusedDrawScore),
    },
};
