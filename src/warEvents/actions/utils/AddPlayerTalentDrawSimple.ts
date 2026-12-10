import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    Lang_TextType,
    Lang_Utils,
    Players_Constants,
    Players_Utils_Filter,
    type AuxiliaryTypes_AuxiliaryTypes,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
} from "../../../internal.ts";
import { WeaAddPlayerTalentDrawSimple } from "../../../proto/schema/CommonProto/WarEvent/WeaAddPlayerTalentDrawSimple.ts";

export function createDefault(): WeaAddPlayerTalentDrawSimple {
    return WeaAddPlayerTalentDrawSimple.fromJson({
        actChoiceCount             : Players_Constants.TalentDraw.DefaultChoiceCount,
        actDrawCount               : Players_Constants.TalentDraw.DefaultDrawCount,
        actRarityWeightMultipliers : [80, 70, 50, 25, 10],
        actUnusedDrawScore         : Players_Constants.TalentDraw.DefaultUnusedDrawScore,
    });
}

export function checkIsValid(
    data                  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaAddPlayerTalentDrawSimple>,
    gameConfig            : GameConfigs_GameConfig.GameConfig,
    playersCountUnneutral : number,
): boolean {
    return (data != null) && (getErrorTip(data, playersCountUnneutral, gameConfig) == null);
}

export function getErrorTip(
    data                  : WeaAddPlayerTalentDrawSimple,
    playersCountUnneutral : number,
    gameConfig            : GameConfigs_GameConfig.GameConfig,
): string | null {
    const conPlayerFilter = data.getConPlayerFilter();
    if (conPlayerFilter != null) {
        const tip = Players_Utils_Filter.getErrorTip(conPlayerFilter, playersCountUnneutral, gameConfig);
        if (tip != null) {
            return tip;
        }
    }

    const choiceCount = data.getActChoiceCount();
    if ((!Number.isInteger(choiceCount)) ||
        (choiceCount < Players_Constants.TalentDraw.MinChoiceCount) ||
        (choiceCount > Players_Constants.TalentDraw.MaxChoiceCount)
    ) {
        return Lang_Utils.getText(Lang_TextType.TextType.InvalidChoiceCountTip);
    }

    const drawCount = data.getActDrawCount();
    if ((!Number.isInteger(drawCount)) ||
        (drawCount < Players_Constants.TalentDraw.MinDrawCount) ||
        (drawCount > Players_Constants.TalentDraw.MaxDrawCount)
    ) {
        return Lang_Utils.getText(Lang_TextType.TextType.InvalidDrawCountTip);
    }

    const weights = data.getActRarityWeightMultipliers();
    if (weights.length !== Players_Constants.TalentDraw.RarityCount) {
        return Lang_Utils.getText(Lang_TextType.TextType.InvalidRarityWeightsTip);
    }

    let sum = 0;
    for (const w of weights) {
        if ((!Number.isInteger(w)) || (w < 0)) {
            return Lang_Utils.getText(Lang_TextType.TextType.InvalidRarityWeightsTip);
        }
        sum += w;
    }
    if (sum <= 0) {
        return Lang_Utils.getText(Lang_TextType.TextType.InvalidRarityWeightsTip);
    }

    const unusedDrawScore = data.getActUnusedDrawScore();
    if ((!Number.isInteger(unusedDrawScore)) ||
        (unusedDrawScore < Players_Constants.TalentDraw.MinUnusedDrawScore) ||
        (unusedDrawScore > Players_Constants.TalentDraw.MaxUnusedDrawScore)
    ) {
        return Lang_Utils.getText(Lang_TextType.TextType.InvalidUnusedDrawScoreTip);
    }

    return null;
}

export function getBriefDesc(data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaAddPlayerTalentDrawSimple>): string | null {
    if (!data) {
        return null;
    }

    return Lang_Utils.getFormattedText(
        Lang_TextType.TextType.FormatPlayerTalentDrawGrant,
        data.getActDrawCount(),
        data.getActChoiceCount(),
        data.getActRarityWeightMultipliers().join(`,`),
        data.getActUnusedDrawScore(),
    );
}

export function getDetailDesc(data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaAddPlayerTalentDrawSimple>): string | null {
    if (!data) {
        return null;
    }

    const textArray: string[] = [];
    const filter = data.getConPlayerFilter();
    if (filter != null) {
        textArray.push(`- ${Players_Utils_Filter.getDescForEmbed(filter)}`);
    } else {
        textArray.push(`- ${Lang_Utils.getText(Lang_TextType.TextType.A0944)}`);
    }
    textArray.push(`- ${Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatChoiceCountDesc, data.getActChoiceCount())}`);
    textArray.push(`- ${Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatDrawCountDesc, data.getActDrawCount())}`);
    textArray.push(`- ${Lang_Utils.getText(Lang_TextType.TextType.RarityWeightMultipliers)}: [${data.getActRarityWeightMultipliers().join(`, `)}]`);
    textArray.push(`- ${Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatUnusedDrawScoreDesc, data.getActUnusedDrawScore())}`);
    return textArray.join(`\n`);
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function executeAsOuterWar(_action: WeaAddPlayerTalentDrawSimple): Promise<void> {
    // Player ticket changes are synced via CommonExtraData.playerArrayAfterAction
}

export async function executeAsLocalWar(
    action        : WeaAddPlayerTalentDrawSimple,
    war           : BaseWar_Model_War.War,
    isFastExecute : boolean,
): Promise<AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation> {
    const changedThings   = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
    const conPlayerFilter = action.getConPlayerFilter();
    const choiceCount     = action.getActChoiceCount();
    const drawCount       = action.getActDrawCount();
    const weights         = action.getActRarityWeightMultipliers();
    const unusedDrawScore = action.getActUnusedDrawScore();

    for (const player of war.getPlayerManager().getAllPlayers()) {
        if (player.checkIsNeutral() || (player.getAliveState() === Players_Constants.AliveStateId.Dead)) {
            continue;
        }
        if ((conPlayerFilter != null) && (!Players_Utils_Filter.checkIsMeet(conPlayerFilter, player))) {
            continue;
        }

        player.enqueueTalentDrawTickets(choiceCount, weights, drawCount, unusedDrawScore, !isFastExecute);
        changedThings.addPlayer(player);
    }

    return changedThings;
}
